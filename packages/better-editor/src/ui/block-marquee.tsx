"use client";

import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { cn } from "cn";
import {
  type ComponentProps,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  clearBlockSelection,
  hasBlockSelection,
  selectBlocks,
} from "../engine/block-selection";
import { blockAt } from "../engine/identity";
import { useEditorInstance } from "./editor-root";
import { useEditorEditable } from "./use-editor-editable";

/** How far the mouse moves before a press becomes a drag, in pixels. */
const DRAG_DISTANCE = 4;
/** The page scrolls while the mouse is this close to its top or bottom edge. */
const SCROLL_EDGE = 48;
/** The fastest that the page scrolls, in pixels per frame. */
const SCROLL_SPEED = 16;

/**
 * How close a press is to text when it still means that text, in pixels. Wide
 * enough to start a selection a little beside a word or between two lines.
 */
const NEAR_TEXT = { x: 24, y: 10 };

/** Elements that handle their own presses. */
const INTERACTIVE =
  'a,button,input,textarea,select,[role="button"],[data-tiptap-controls]';

type Point = { x: number; y: number };
type Box = { bottom: number; left: number; right: number; top: number };
type Row = Box & { id: string };

/**
 * Select whole blocks by dragging a box over them with the mouse.
 *
 * The drag starts in blank space: around the blocks, in an empty block, or
 * beside a short line. Dragging from text or close to it still selects text.
 * Touch screens scroll with the same gesture, so nothing happens there. Install
 * `blockSelectionExtension` to show which blocks are selected.
 *
 * @param surface - Selector for an ancestor of the editor whose blank space can
 *   start a drag too, such as a page with wide margins.
 *
 * @example
 * ```tsx
 * <EditorRoot editor={editor}>
 *   <EditorContent />
 *   <BlockMarquee surface="main" />
 * </EditorRoot>
 * ```
 */
export function BlockMarquee({
  className,
  editor: explicit,
  style,
  surface,
  ...props
}: Omit<ComponentProps<"div">, "children"> & {
  editor?: Editor;
  surface?: string;
}) {
  const editor = useEditorInstance(explicit);
  const editable = useEditorEditable(editor);
  const mouse = useSyncExternalStore(subscribeToPointer, hasMouse, () => false);
  const stop = useRef<() => void>(undefined);
  const [box, setBox] = useState<Box>();
  useEffect(() => {
    if (!editor || !editable || !mouse) return;
    const { dom } = editor.view;
    const area =
      dom.closest<HTMLElement>(surface ?? "[data-better-editor-root]") ?? dom;
    const press = (event: MouseEvent) => {
      if (!startsMarquee(event, editor)) return;
      // Keeps the browser from selecting text. It also keeps the focus, so a
      // press without a drag has to do both by hand.
      event.preventDefault();
      stop.current = trackMarquee(editor, event, setBox);
    };
    area.addEventListener("mousedown", press);
    return () => {
      area.removeEventListener("mousedown", press);
      stop.current?.();
    };
  }, [editor, editable, mouse, surface]);
  if (!box) return null;
  return createPortal(
    <div
      aria-hidden
      {...props}
      className={cn("better-editor-marquee", className)}
      style={{
        height: box.bottom - box.top,
        left: box.left,
        top: box.top,
        width: box.right - box.left,
        ...style,
      }}
    />,
    document.body,
  );
}

/** Whether people mainly point with something precise. Phones do not. */
const hasMouse = () => window.matchMedia("(pointer: fine)").matches;
function subscribeToPointer(changed: () => void) {
  const query = window.matchMedia("(pointer: fine)");
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

/** Whether a press is on blank space, and not the start of something else. */
function startsMarquee(event: MouseEvent, editor: Editor) {
  const { target } = event;
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    editor.isDestroyed ||
    editor.isEmpty ||
    !(target instanceof Element) ||
    target.closest(INTERACTIVE)
  )
    return false;
  if (editor.view.dom.contains(target)) {
    const body = target.closest("[data-better-editor-body]");
    return !body || isBlankIn(body, event, editor);
  }
  // A title or other text beside the editor keeps its own selection.
  return ![...target.childNodes].some(
    (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
  );
}

/** Whether a press inside a block is away from everything in it. */
function isBlankIn(body: Element, press: MouseEvent, editor: Editor) {
  // The second press of a double click selects a word, wherever it is.
  if (press.detail > 1) return false;
  // Tables, images and embedded notes have their own way to be selected.
  const id = body.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
  if (body.closest(".better-editor-tiptap") !== editor.view.dom || !id)
    return false;
  if (!blockAt(editor.state.doc, id).node.firstChild?.isTextblock) return false;
  const content = document.createRange();
  content.selectNodeContents(body);
  return ![...content.getClientRects()].some(
    (rect) =>
      rect.width > 0 &&
      press.clientX > rect.left - NEAR_TEXT.x &&
      press.clientX < rect.right + NEAR_TEXT.x &&
      press.clientY > rect.top - NEAR_TEXT.y &&
      press.clientY < rect.bottom + NEAR_TEXT.y,
  );
}

/** Follow one press until its release. Returns a function that abandons it. */
function trackMarquee(
  editor: Editor,
  press: MouseEvent,
  show: (box: Box | undefined) => void,
) {
  const { dom } = editor.view;
  const scroller = scrollParent(dom);
  // Positions are relative to the editor, so they hold while the page scrolls.
  const local = ({ x, y }: Point): Point => {
    const { left, top } = dom.getBoundingClientRect();
    return { x: x - left, y: y - top };
  };
  const start = local(press);
  let mouse: Point = press;
  let dragging = false;
  let frame: number | undefined;
  let rows: Row[] | undefined;
  let last = "";
  const measure = () => {
    rows = undefined;
  };
  const update = () => {
    frame = undefined;
    const scrolled = scrollNearEdge(scroller, mouse.y);
    const end = local(mouse);
    const area: Box = {
      bottom: Math.max(start.y, end.y),
      left: Math.min(start.x, end.x),
      right: Math.max(start.x, end.x),
      top: Math.min(start.y, end.y),
    };
    const { left, top } = dom.getBoundingClientRect();
    show({
      bottom: area.bottom + top,
      left: area.left + left,
      right: area.right + left,
      top: area.top + top,
    });
    rows ??= measureRows(dom);
    const touched = rows.filter(
      (row) =>
        row.top < area.bottom &&
        row.bottom > area.top &&
        row.left < area.right &&
        row.right > area.left,
    );
    const first = touched[0]?.id;
    const final = touched.at(-1)?.id;
    if (`${first} ${final}` !== last) {
      last = `${first} ${final}`;
      const tr =
        first && final
          ? selectBlocks(editor.state, first, final)
          : clearBlockSelection(editor.state);
      if (tr) editor.view.dispatch(tr);
    }
    if (scrolled) request();
  };
  const request = () => {
    frame ??= requestAnimationFrame(update);
  };
  const move = (event: MouseEvent) => {
    // The button was let go outside the window.
    if (!event.buttons) return finish();
    mouse = event;
    if (!dragging) {
      if (
        Math.hypot(
          event.clientX - press.clientX,
          event.clientY - press.clientY,
        ) < DRAG_DISTANCE
      )
        return;
      dragging = true;
      // Controls that follow the selection wait until the drag is over.
      releaseFocus();
    }
    request();
  };
  // The wheel works during a drag, and moves the blocks under the mouse.
  const scroll = () => {
    if (dragging) request();
  };
  const stop = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", finish);
    document.removeEventListener("scroll", scroll, true);
    editor.off("update", measure);
    show(undefined);
  };
  const finish = () => {
    // The mouse can be let go before the last movement was drawn.
    if (dragging && frame !== undefined) {
      cancelAnimationFrame(frame);
      update();
    }
    stop();
    if (editor.isDestroyed) return;
    if (!dragging) return click(editor, press);
    if (hasBlockSelection(editor.state)) editor.view.focus();
  };
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", finish);
  editor.on("update", measure);
  document.addEventListener("scroll", scroll, true);
  return stop;
}

/** What the browser would have done with a press that did not become a drag. */
function click(editor: Editor, { clientX, clientY, target }: MouseEvent) {
  const { view } = editor;
  const cleared = clearBlockSelection(editor.state);
  const inside = target instanceof Node && view.dom.contains(target);
  const pos = inside && view.posAtCoords({ left: clientX, top: clientY });
  if (pos) {
    // Tiptap's focus command waits for a frame, and would lose the next key.
    const caret = TextSelection.near(view.state.doc.resolve(pos.pos));
    view.dispatch(view.state.tr.setSelection(caret));
    view.focus();
  } else {
    if (cleared) view.dispatch(cleared);
    releaseFocus();
  }
}

function releaseFocus() {
  const { activeElement } = document;
  if (activeElement instanceof HTMLElement) activeElement.blur();
}

/** The visible blocks of this editor, without those of embedded notes. */
function measureRows(dom: HTMLElement): Row[] {
  const origin = dom.getBoundingClientRect();
  const rows: Row[] = [];
  for (const body of dom.querySelectorAll("[data-better-editor-body]")) {
    const rect = body.getBoundingClientRect();
    const id = body.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
    if (!id || !rect.height || body.closest(".better-editor-tiptap") !== dom)
      continue;
    rows.push({
      bottom: rect.bottom - origin.top,
      id,
      left: rect.left - origin.left,
      right: rect.right - origin.left,
      top: rect.top - origin.top,
    });
  }
  return rows;
}

function scrollParent(element: Element): Element {
  for (let node = element.parentElement; node; node = node.parentElement)
    if (
      /auto|scroll/.test(getComputedStyle(node).overflowY) &&
      node.scrollHeight > node.clientHeight
    )
      return node;
  return document.scrollingElement ?? document.documentElement;
}

/** Scroll when the mouse is near an edge. Returns whether anything moved. */
function scrollNearEdge(scroller: Element, y: number) {
  const page = scroller === document.scrollingElement;
  const rect = scroller.getBoundingClientRect();
  const top = page ? 0 : rect.top;
  const bottom = page ? window.innerHeight : rect.bottom;
  const past = Math.max(0, y - bottom + SCROLL_EDGE);
  const before = Math.max(0, top + SCROLL_EDGE - y);
  const step = ((past - before) / SCROLL_EDGE) * SCROLL_SPEED;
  const previous = scroller.scrollTop;
  scroller.scrollTop += Math.max(-SCROLL_SPEED, Math.min(SCROLL_SPEED, step));
  return scroller.scrollTop !== previous;
}
