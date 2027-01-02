"use client";

import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { useIsMobile } from "@acme/ui/use-mobile";
import {
  autoUpdate,
  type Middleware,
  offset,
  shift,
  useFloating,
} from "@floating-ui/react";
import type { Editor } from "@tiptap/core";
import { cn } from "cn";
import { EllipsisVertical } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { blockDrag } from "../engine/block-drag";
import { leftEdge } from "../engine/block-hit-test";
import { blockDragSelection, blocksOfHandle } from "../engine/commands";
import { blockAt } from "../engine/identity";
import { setMeantBlock } from "../engine/meant-block";
import { lastPress } from "../engine/page-pointer";
import { AddBlock } from "./add-block";
import { BlockBar } from "./block-bar";
import { blockExtent } from "./block-extent";
import { BlockMenuTarget } from "./block-menu";
import { EditorHint, isPointerClick, restoreEditorFocus } from "./controls";
import { useEditorSnapshot } from "./use-editor-snapshot";
import { useHandlePress } from "./use-handle-press";
import {
  useHoldMeantBlock,
  useLargeControls,
  useMeantBlock,
} from "./use-meant-block";
import { useMenuKeys } from "./use-menu-keys";

// React adds the row of a code block after the document changes.
const bodyOf = (block: HTMLElement) =>
  block.querySelector<HTMLElement>("[data-better-editor-body]") ?? block;

/**
 * Keeps the block of a position together with that position, and what the
 * controls can be drawn from. They move a moment after their block changes, so
 * the two can differ.
 */
const drawnBlock: Middleware = {
  fn({ elements: { reference }, rects }) {
    const block =
      "contextElement" in reference ? reference.contextElement : undefined;
    if (!(block instanceof HTMLElement)) return {};
    return {
      data: {
        // All that it is for, which can be more than this block.
        height: rects.reference.height,
        id: block.dataset.blockId,
        indent:
          block.getBoundingClientRect().left -
          reference.getBoundingClientRect().left,
      },
    };
  },
  name: "drawnBlock",
};

function hasBlock(editor: Editor, id: string) {
  try {
    return Boolean(blockAt(editor.state.doc, id));
  } catch {
    return false;
  }
}

/**
 * Keep a finger on the handle away from the caret. In an empty block the caret
 * is right beside the handle, and an iPhone can take a finger that lands close
 * by to move it. Then the page hears nothing more of that finger.
 *
 * React can't prevent the default here, because it listens passively.
 */
function keepFinger(handle: HTMLElement | null) {
  if (!handle) return;
  const keep = (event: TouchEvent) => event.preventDefault();
  handle.addEventListener("touchstart", keep, { passive: false });
  return () => handle.removeEventListener("touchstart", keep);
}

/** A handle is at least this tall. */
const MIN_HEIGHT = 20;
/** The menu opens beside this much of a tall handle. */
const MENU_ANCHOR_HEIGHT = 44;

/**
 * The part of a handle around a height on screen. A handle can be taller than
 * the window, and its menu belongs where the person pressed it.
 */
function partOf(handle: Element, clientY: number) {
  const at = clientY - handle.getBoundingClientRect().top;
  return {
    contextElement: handle,
    getBoundingClientRect() {
      const { height, left, top, width } = handle.getBoundingClientRect();
      const part = Math.min(height, MENU_ANCHOR_HEIGHT);
      const start = Math.min(Math.max(at - part / 2, 0), height - part);
      return new DOMRect(left, top + start, width, part);
    },
  };
}

/**
 * The handle of the meant block. It starts a drag, and opens the block's menu.
 * On a phone, the same menu is a bar at the bottom.
 */
export function TiptapSideMenu({
  editor,
  visible,
  renderMenu,
  renderHandle,
}: {
  editor: Editor;
  visible: boolean;
  renderMenu: (target: { editor: Editor; blockId?: string }) => React.ReactNode;
  renderHandle?: React.ReactNode;
}) {
  const state = useEditorSnapshot(editor);
  const large = useLargeControls();
  const phone = useIsMobile();
  const id = useMeantBlock(editor);
  const consumedClick = useRef(false);
  const dragClosedMenu = useRef(false);
  const [open, setOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<ReturnType<typeof partOf>>();
  const [press, setPress] = useHandlePress(editor, {
    onDrag() {
      dragClosedMenu.current = true;
      setOpen(false);
    },
    onTap: () => toggleMenu(),
  });
  const pressed = Boolean(press);
  useHoldMeantBlock(editor, open || pressed);
  useMenuKeys(editor, open && !phone);
  const shown = Boolean(id && (visible || open || pressed));
  const floating = useFloating({
    middleware: [
      offset(large ? 5 : 6),
      shift({
        altBoundary: large,
        crossAxis: true,
        // For left placement, the main axis is vertical. Never move the rail
        // away from its block to fit above a mobile keyboard.
        mainAxis: false,
        padding: 4,
      }),
      drawnBlock,
    ],
    open: shown,
    placement: "left-start",
    // The dots are `position: sticky`, which would take the place from before a
    // transform for the place of the handle.
    transform: false,
    // The handle lies in the note and scrolls with it. Only a change of the
    // layout moves it, outside of ResizeObserver delivery.
    whileElementsMounted: (reference, floating, update) => {
      let frame: number | undefined;
      const place = () => {
        if (frame !== undefined) return;
        frame = requestAnimationFrame(() => {
          frame = undefined;
          update();
        });
      };
      const cleanup = autoUpdate(reference, floating, place, {
        ancestorScroll: false,
      });
      return () => {
        cleanup();
        if (frame !== undefined) cancelAnimationFrame(frame);
      };
    },
  });
  const about = useRef(id);
  useEffect(() => {
    const previous = about.current;
    about.current = id;
    if (!previous || previous === id || hasBlock(editor, previous)) return;
    // The block was deleted. An unfinished press, menu or drag would otherwise
    // stay active without it, and keep the handles of every other block hidden.
    setPress(undefined);
    setOpen(false);
  }, [editor, id, setPress]);
  useEffect(() => {
    if (!id) return;
    const nodes = blocksOfHandle(editor.state, id)
      .map((own) => editor.view.nodeDOM(blockAt(editor.state.doc, own).pos))
      .filter((node) => node instanceof HTMLElement);
    const [first, last] = [nodes[0], nodes.at(-1)];
    if (!first || !last) return;
    floating.refs.setPositionReference({
      contextElement: first,
      getBoundingClientRect() {
        // For a finger, the handle of a nested block stays in the margin too.
        const left = large
          ? editor.view.dom.getBoundingClientRect().left +
            (Number.parseFloat(getComputedStyle(editor.view.dom).paddingLeft) ||
              0)
          : Math.min(...nodes.map((node) => leftEdge(bodyOf(node))));
        const { top } = blockExtent(first);
        const height = blockExtent(last).bottom - top;
        // A divider is only a line. Its handle goes around it.
        const more = Math.max(MIN_HEIGHT - height, 0);
        return new DOMRect(left, top - more / 2, 0, height + more);
      },
    });
  }, [editor, id, state, large, floating.refs]);
  const select = (id: string) =>
    editor.view.dispatch(
      editor.state.tr.setSelection(blockDragSelection(editor.state, id)),
    );
  const toggleMenu = () => {
    if (!id) return;
    if (!open) {
      dragClosedMenu.current = false;
      select(id);
    }
    setOpen(!open);
  };
  if (!shown || !id) return null;
  const drag = blockDrag(editor);
  const drawn = floating.middlewareData.drawnBlock;
  const several = blocksOfHandle(editor.state, id).length > 1;
  const target = { blockId: several ? undefined : id, editor };
  const menu = renderMenu(target);
  return (
    <>
      <div
        data-tiptap-controls=""
        data-tiptap-owner={editor.instanceId}
        data-tiptap-side-menu=""
        className="better-editor-side-menu"
        data-touch={large ? "true" : undefined}
        ref={floating.refs.setFloating}
        style={{
          ...floating.floatingStyles,
          // What the styles draw the controls from.
          "--better-editor-block-height": `${drawn?.height ?? 0}px`,
          "--better-editor-block-indent": `${drawn?.indent ?? 0}px`,
          // Until it has a position, it would cover whatever is now at its
          // old one, such as the arrow of a toggle.
          visibility: floating.isPositioned ? undefined : "hidden",
        }}
      >
        {!large && !several && !pressed && <AddBlock editor={editor} id={id} />}
        <DropdownMenu
          modal={false}
          open={open && !phone}
          onOpenChange={(value, details) => {
            if (value && (press || consumedClick.current)) {
              details.cancel();
              return;
            }
            if (value) {
              dragClosedMenu.current = false;
              select(id);
            }
            setOpen(value);
          }}
        >
          <DropdownMenuTrigger
            ref={keepFinger}
            onPointerDown={(event) => {
              if (event.button !== 0 || !event.isPrimary || press) return;
              // The release opens the menu, not the click after it.
              consumedClick.current = true;
              // Take the block that the person sees the handle beside.
              const target = typeof drawn?.id === "string" ? drawn.id : id;
              setMeantBlock(editor, target);
              // Otherwise an embedded page would take the pointer during a drag.
              event.currentTarget.setPointerCapture(event.pointerId);
              setMenuAnchor(partOf(event.currentTarget, event.clientY));
              setPress({
                id: target,
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
              });
            }}
            onKeyDown={() => {
              if (press) return;
              consumedClick.current = false;
              setMenuAnchor(undefined);
            }}
            onMouseDown={(event) => {
              event.preventBaseUIHandler();
              // The note keeps the focus and the caret.
              event.preventDefault();
              if (lastPress() !== "touch") select(id);
            }}
            onClick={(event) => {
              event.preventBaseUIHandler();
              if (press || (consumedClick.current && isPointerClick(event)))
                return;
              toggleMenu();
            }}
            render={
              <EditorHint label={several ? "Drag to move all" : "Drag to move"}>
                <Button
                  aria-label="Block actions"
                  aria-description="Drag to move the block. The menu can move it too."
                  aria-expanded={open}
                  aria-pressed={drag ? true : undefined}
                  data-pressed={pressed ? "" : undefined}
                  variant="ghost"
                  size="icon-sm"
                  className={cn(
                    "better-editor-block-grip",
                    drag?.copy
                      ? "cursor-copy"
                      : "cursor-grab active:cursor-grabbing",
                  )}
                  // A long press with a finger can start the browser's drag.
                  onDragStart={(event) => event.preventDefault()}
                >
                  <span className="better-editor-block-dots">
                    {renderHandle ?? <EllipsisVertical />}
                  </span>
                </Button>
              </EditorHint>
            }
          />
          <DropdownMenuContent
            anchor={menuAnchor}
            data-tiptap-controls=""
            data-tiptap-owner={editor.instanceId}
            finalFocus={() => {
              return dragClosedMenu.current
                ? false
                : restoreEditorFocus(editor);
            }}
          >
            <DropdownMenuGroup>
              <BlockMenuTarget {...target}>{menu}</BlockMenuTarget>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {phone && (
        <BlockBar
          editor={editor}
          open={open}
          onClose={() => setOpen(false)}
          onFollow={(next) => {
            about.current = next;
            setMeantBlock(editor, next);
          }}
        >
          <BlockMenuTarget editor={editor}>{menu}</BlockMenuTarget>
        </BlockBar>
      )}
    </>
  );
}
