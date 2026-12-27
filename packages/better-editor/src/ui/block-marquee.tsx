"use client";

import {
  type ComponentProps,
  createContext,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { isTouch, onPagePointer } from "../engine/page-pointer";

/** How far the mouse moves before a press becomes a drag, in pixels. */
const DRAG_DISTANCE = 4;
/** The page scrolls while the mouse is this close to its top or bottom edge. */
const SCROLL_EDGE = 48;
/** The fastest that the page scrolls, in pixels per frame. */
const SCROLL_SPEED = 16;

/** Elements that handle their own presses. */
const INTERACTIVE =
  'a,button,input,label,select,summary,textarea,[role="button"],[data-tiptap-controls]';

type Point = { x: number; y: number };
type Box = { bottom: number; left: number; right: number; top: number };
type Row = Box & { id: string };

/** What the box needs from an editor. `EditorRoot` supplies it. */
export type MarqueeEditor = {
  /** The element that holds the blocks. */
  readonly dom: HTMLElement;
  readonly isEmpty: boolean;
  /** Whether a press inside the editor is away from everything in it. */
  isBlank(press: MouseEvent): boolean;
  /** Select from one block to another, by their IDs. */
  select(first: string, last: string): void;
  /** Go back from selected blocks to a caret. */
  clear(): void;
  placeCaret(press: MouseEvent): void;
  /** Let the keyboard work on the selected blocks. */
  focusSelection(): void;
  /** @returns A function that stops listening. */
  onUpdate(listener: () => void): () => void;
};

/** Adds an editor to the marquee around it. Returns a function that removes it. */
export const MarqueeContext = createContext<
  ((editor: MarqueeEditor) => () => void) | undefined
>(undefined);

/**
 * Select whole blocks by dragging a box over them with the mouse.
 *
 * Put it around everything whose blank space can start a drag, such as the
 * whole page with its margins. Each `EditorRoot` inside takes part on its own.
 * If there are several, a drag selects in the one at the height of the press,
 * or else in the first one it goes towards.
 *
 * A drag from an empty block or from beside a short line works too. Dragging
 * from text or close to it still selects text. Touch screens scroll with the
 * same gesture, so nothing happens there.
 *
 * @example
 * ```tsx
 * <BlockMarquee className="page">
 *   <h1>{title}</h1>
 *   <EditorRoot editor={editor}>
 *     <EditorContent />
 *   </EditorRoot>
 * </BlockMarquee>
 * ```
 */
export function BlockMarquee({
  children,
  onMouseDown,
  ...props
}: ComponentProps<"div">) {
  const [editors] = useState(() => new Set<MarqueeEditor>());
  const register = useCallback(
    (editor: MarqueeEditor) => {
      editors.add(editor);
      return () => void editors.delete(editor);
    },
    [editors],
  );
  const [box, setBox] = useState<Box>();
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  // `isTouch` only follows the pointer while somebody listens. A page can have
  // this panel before it has an editor.
  useEffect(() => onPagePointer(() => {}), []);

  function press(event: ReactMouseEvent<HTMLDivElement>) {
    onMouseDown?.(event);
    if (
      event.defaultPrevented ||
      !startsMarquee(event.nativeEvent, event.currentTarget, editors)
    )
      return;
    // Keeps the browser from selecting text. It also keeps the focus, so a
    // press without a drag has to do both by hand.
    event.preventDefault();
    stop.current?.();
    stop.current = trackMarquee(editors, event.nativeEvent, setBox);
  }

  return (
    <MarqueeContext value={register}>
      {/** biome-ignore lint/a11y/noStaticElementInteractions: It only hears presses on what is inside, and is no control itself. */}
      <div {...props} onMouseDown={press}>
        {children}
      </div>
      {box &&
        createPortal(
          <div
            aria-hidden
            className="better-editor-marquee"
            style={{
              height: box.bottom - box.top,
              left: box.left,
              top: box.top,
              width: box.right - box.left,
            }}
          />,
          document.body,
        )}
    </MarqueeContext>
  );
}

/** Whether a press is on blank space, and not the start of something else. */
function startsMarquee(
  event: MouseEvent,
  area: HTMLElement,
  editors: ReadonlySet<MarqueeEditor>,
) {
  const { target } = event;
  if (
    event.button !== 0 ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    !(target instanceof Element) ||
    // React also reports presses in menus that are drawn elsewhere.
    !area.contains(target) ||
    target.closest(INTERACTIVE) ||
    isOnScrollbar(event, area) ||
    // Phones report a tap as a mouse press too.
    isTouch() ||
    !window.matchMedia("(any-pointer: fine)").matches
  )
    return false;
  const inside = editorWith(editors, target);
  if (inside) return !inside.isEmpty && inside.isBlank(event);
  // A read-only editor does not take part. Its blank space stays its own.
  if (target.closest(".better-editor-tiptap")) return false;
  // Only outside: ProseMirror marks an editor as draggable while it is pressed.
  if (target.closest('[draggable="true"]')) return false;
  // A title or other text beside the editor keeps its own selection.
  if (
    [...target.childNodes].some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
    )
  )
    return false;
  // The space around an empty editor is for starting to write in it.
  const all = [...editors];
  return (
    all.some((editor) => !editor.isEmpty) &&
    !all.some((editor) => editor.isEmpty && distanceTo(editor, event) === 0)
  );
}

/** A scrollbar belongs to the element, but lies outside its client area. */
function isOnScrollbar(
  { clientX, clientY, target }: MouseEvent,
  area: Element,
) {
  if (target !== area) return false;
  const { left, top } = area.getBoundingClientRect();
  return (
    clientX >= left + area.clientLeft + area.clientWidth ||
    clientY >= top + area.clientTop + area.clientHeight
  );
}

function editorWith(editors: Iterable<MarqueeEditor>, target: Element) {
  for (const editor of editors) if (editor.dom.contains(target)) return editor;
}

/**
 * How far a press is above or below an editor, with its title and toolbar.
 *
 * @returns Negative if the press is above it, and 0 if it is at its height.
 */
function distanceTo({ dom }: MarqueeEditor, { clientY }: MouseEvent) {
  const { bottom, top } = (
    dom.closest("[data-better-editor-root]") ?? dom
  ).getBoundingClientRect();
  if (clientY < top) return clientY - top;
  return Math.max(0, clientY - bottom);
}

/**
 * The editor that a drag from outside selects in: the one at the height of the
 * press, or else the nearest one in the direction of the drag.
 */
function editorBeside(
  editors: Iterable<MarqueeEditor>,
  press: MouseEvent,
  mouse: MouseEvent,
) {
  const down = mouse.clientY >= press.clientY;
  let nearest: MarqueeEditor | undefined;
  let shortest = Number.POSITIVE_INFINITY;
  for (const editor of editors) {
    if (editor.isEmpty) continue;
    const distance = distanceTo(editor, press);
    if (distance !== 0 && distance < 0 !== down) continue;
    if (Math.abs(distance) >= shortest) continue;
    nearest = editor;
    shortest = Math.abs(distance);
  }
  return nearest;
}

/** Follow one press until its release. Returns a function that abandons it. */
function trackMarquee(
  editors: ReadonlySet<MarqueeEditor>,
  press: MouseEvent,
  show: (box: Box | undefined) => void,
) {
  const inside =
    press.target instanceof Element
      ? editorWith(editors, press.target)
      : undefined;
  let mouse = press;
  let drag: ReturnType<typeof dragOver> | undefined;
  let frame: number | undefined;
  const update = () => {
    frame = undefined;
    if (!drag) return;
    // A long list removes an editor that has scrolled far away.
    if (!editors.has(drag.editor)) return stop();
    const { box, scrolled } = drag.moveTo(mouse);
    show(box);
    if (scrolled) request();
  };
  const request = () => {
    frame ??= requestAnimationFrame(update);
  };
  const clearOthers = (editor?: MarqueeEditor) => {
    for (const other of editors) if (other !== editor) other.clear();
  };
  const move = (event: MouseEvent) => {
    // The button was let go outside the window.
    if (!event.buttons) return finish();
    mouse = event;
    if (!drag) {
      if (
        Math.hypot(
          event.clientX - press.clientX,
          event.clientY - press.clientY,
        ) < DRAG_DISTANCE
      )
        return;
      const editor = inside ?? editorBeside(editors, press, event);
      if (!editor) return;
      drag = dragOver(editor, press);
      clearOthers(editor);
      // Controls that follow the selection wait until the drag is over.
      releaseFocus();
    }
    request();
  };
  // The wheel works during a drag, and moves the blocks under the mouse.
  const scroll = () => {
    if (drag) request();
  };
  const stop = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", finish);
    document.removeEventListener("scroll", scroll, true);
    drag?.stop();
    show(undefined);
  };
  const finish = () => {
    // The mouse can be let go before the last movement was drawn.
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
      update();
    }
    stop();
    if (drag) {
      if (editors.has(drag.editor)) drag.editor.focusSelection();
      return;
    }
    // What the browser would have done with a press that was not a drag.
    clearOthers(inside);
    if (!inside) releaseFocus();
    else if (editors.has(inside)) inside.placeCaret(press);
  };
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", finish);
  document.addEventListener("scroll", scroll, true);
  return stop;
}

/** Select the blocks of one editor between a press and the mouse. */
function dragOver(editor: MarqueeEditor, press: MouseEvent) {
  const { dom } = editor;
  const scroller = scrollParent(dom);
  // Positions are relative to the editor, so they hold while the page scrolls.
  const local = ({ x, y }: Point): Point => {
    const { left, top } = dom.getBoundingClientRect();
    return { x: x - left, y: y - top };
  };
  const start = local(press);
  let rows: Row[] | undefined;
  let last = "";
  return {
    editor,
    moveTo(mouse: Point) {
      const scrolled = scrollNearEdge(scroller, mouse.y);
      const end = local(mouse);
      const area: Box = {
        bottom: Math.max(start.y, end.y),
        left: Math.min(start.x, end.x),
        right: Math.max(start.x, end.x),
        top: Math.min(start.y, end.y),
      };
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
        if (first && final) editor.select(first, final);
        else editor.clear();
      }
      const { left, top } = dom.getBoundingClientRect();
      const box: Box = {
        bottom: area.bottom + top,
        left: area.left + left,
        right: area.right + left,
        top: area.top + top,
      };
      return { box, scrolled };
    },
    /** Another person's edit can move the blocks. */
    stop: editor.onUpdate(() => {
      rows = undefined;
    }),
  };
}

function releaseFocus() {
  const { activeElement } = document;
  if (activeElement instanceof HTMLElement) activeElement.blur();
  getSelection()?.removeAllRanges();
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
