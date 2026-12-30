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
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { cn } from "cn";
import { GripVertical, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { blockDrag } from "../engine/block-drag";
import {
  blockDragSelection,
  editBlocks,
  selectedBlock,
  selectedBlocks,
} from "../engine/commands";
import { createEditorId } from "../engine/id";
import { blockAt } from "../engine/identity";
import { setMeantBlock } from "../engine/meant-block";
import { lastPress } from "../engine/page-pointer";
import { slashKey } from "../engine/suggestions";
import { BlockBar } from "./block-bar";
import { blockExtent } from "./block-extent";
import { BlockMenuTarget } from "./block-menu";
import { EditorHint, isPointerClick, restoreEditorFocus } from "./controls";
import { firstLine } from "./first-line";
import { useEditorSnapshot } from "./use-editor-snapshot";
import { useHandlePress } from "./use-handle-press";
import {
  useHoldMeantBlock,
  useLargeControls,
  useMeantBlock,
} from "./use-meant-block";

// React adds the row of a code block after the document changes.
const bodyOf = (block: HTMLElement) =>
  block.querySelector<HTMLElement>("[data-better-editor-body]") ?? block;

/**
 * Keeps the block of a position together with that position, and what the
 * controls can be drawn from. They move a moment after their block changes, so
 * the two can differ.
 */
const drawnBlock: Middleware = {
  fn({ elements: { reference } }) {
    const block =
      "contextElement" in reference ? reference.contextElement : undefined;
    if (!(block instanceof HTMLElement)) return {};
    const { bottom, top } = blockExtent(block);
    const line = firstLine(bodyOf(block));
    return {
      data: {
        firstLine: (line.top + line.bottom) / 2 - top,
        height: bottom - top,
        id: block.dataset.blockId,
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
  const shown = Boolean(id && (visible || open || pressed));
  const floating = useFloating({
    middleware: [
      offset(4),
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
    const node = editor.view.nodeDOM(blockAt(editor.state.doc, id).pos);
    if (!(node instanceof HTMLElement)) return;
    floating.refs.setPositionReference({
      contextElement: node,
      getBoundingClientRect() {
        const body = bodyOf(node);
        // Nested touch controls stay in the outer gutter so their 44px targets
        // cannot cover text in the following, less-indented row.
        const left = large
          ? editor.view.dom.getBoundingClientRect().left +
            (Number.parseFloat(getComputedStyle(editor.view.dom).paddingLeft) ||
              0)
          : (
              body.closest(".better-editor-table-wrapper") ?? body
            ).getBoundingClientRect().left;
        const { bottom, top } = blockExtent(node);
        return new DOMRect(left, top, 0, bottom - top);
      },
    });
  }, [editor, id, state, large, floating.refs]);
  const select = (id: string, preserve = true) => {
    const target = blockAt(editor.state.doc, id);
    editor.view.dispatch(
      editor.state.tr.setSelection(
        preserve
          ? blockDragSelection(editor.state, id)
          : NodeSelection.create(editor.state.doc, target.pos),
      ),
    );
    const selected = selectedBlock(editor.state);
    if (!selected) throw new Error("Selected block is unavailable");
    return selected;
  };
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
  const addBlock = (
    <EditorHint label="Add a block below">
      <Button
        aria-label="Add block"
        className="better-editor-add-block"
        variant="ghost"
        size="icon-sm"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (editor.isDestroyed || !editor.isEditable) return;
          const target = select(id, false);
          const body = target.node.firstChild;
          const reuse = body?.type.name === "paragraph" && !body.content.size;
          const fresh = reuse ? target.id : createEditorId();
          const tr = reuse
            ? editor.state.tr
            : editBlocks(
                editor.state.tr,
                [
                  {
                    afterId: target.id,
                    block: { id: fresh, type: "paragraph" },
                    parentId: target.parentId,
                    type: "insert",
                  },
                ],
                fresh,
              );
          tr.setSelection(
            TextSelection.create(tr.doc, blockAt(tr.doc, fresh).pos + 2),
          );
          editor.view.focus();
          editor.view.dispatch(
            tr.setMeta(slashKey, { open: true }).scrollIntoView(),
          );
        }}
      >
        <Plus />
      </Button>
    </EditorHint>
  );
  const target = {
    blockId: selectedBlocks(editor.state).length > 1 ? undefined : id,
    editor,
  };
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
          "--better-editor-first-line": `${drawn?.firstLine ?? 0}px`,
          // Until it has a position, it would cover whatever is now at its
          // old one, such as the arrow of a toggle.
          visibility: floating.isPositioned ? undefined : "hidden",
        }}
      >
        {!large && addBlock}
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
              <EditorHint label="Drag to move">
                <Button
                  aria-label="Block actions"
                  aria-description="Drag to move the block. The menu can move it too."
                  aria-expanded={open}
                  aria-pressed={drag ? true : undefined}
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
                  {renderHandle ?? <GripVertical />}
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
