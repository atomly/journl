"use client";

import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import {
  autoUpdate,
  type Middleware,
  offset,
  shift,
  useFloating,
} from "@floating-ui/react";
import type { Editor } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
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
import { EditorHint, isPointerClick, restoreEditorFocus } from "./controls";
import { useEditorSnapshot } from "./use-editor-snapshot";
import { useHandlePress } from "./use-handle-press";
import {
  useHoldMeantBlock,
  useLargeControls,
  useMeantBlock,
} from "./use-meant-block";

/**
 * Keeps the block of a position together with that position. The handle moves
 * a moment after its block changes, so the two can differ.
 */
const drawnBlock: Middleware = {
  fn({ elements: { reference } }) {
    const node =
      "contextElement" in reference ? reference.contextElement : undefined;
    return {
      data: {
        id: node instanceof HTMLElement ? node.dataset.blockId : undefined,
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

/** The handle of the meant block. It opens the block's menu and starts a drag. */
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
  const id = useMeantBlock(editor);
  const consumedClick = useRef(false);
  const dragClosedMenu = useRef(false);
  const [open, setOpen] = useState(false);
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
        // React adds the row of a code block after the document changes.
        const body =
          node.querySelector<HTMLElement>("[data-better-editor-body]") ?? node;
        const rect = body.getBoundingClientRect();
        const codeHeader =
          body.dataset.betterEditorBody === "codeBlock"
            ? (body.querySelector(
                '.better-editor-code-controls [role="combobox"]',
              ) ?? body.querySelector(".better-editor-code-controls"))
            : null;
        const divider =
          body.dataset.betterEditorBody === "divider"
            ? body.querySelector("hr")
            : null;
        const line = codeHeader ?? divider ?? body;
        const style = getComputedStyle(line);
        const padding = Number.parseFloat(style.paddingTop) || 0;
        const lineHeight = Number.parseFloat(style.lineHeight) || 24;
        const handleHeight = large ? 44 : 28;
        // Nested touch controls stay in the outer gutter so their 44px targets
        // cannot cover text in the following, less-indented row.
        const left = large
          ? editor.view.dom.getBoundingClientRect().left +
            (Number.parseFloat(getComputedStyle(editor.view.dom).paddingLeft) ||
              0)
          : (body
              .closest(".better-editor-table-wrapper")
              ?.getBoundingClientRect().left ?? rect.left);
        const lineRect = line.getBoundingClientRect();
        const center =
          codeHeader || divider
            ? lineRect.top + lineRect.height / 2
            : lineRect.top + padding + lineHeight / 2;
        return new DOMRect(
          left,
          center - handleHeight / 2 - 2,
          rect.width,
          large ? Math.max(handleHeight, rect.height) : handleHeight,
        );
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
  const addBlock = (
    <EditorHint label="Add a block below">
      <Button
        aria-label="Add block"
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
  return (
    <div
      data-tiptap-controls=""
      data-tiptap-owner={editor.instanceId}
      data-tiptap-side-menu=""
      className="better-editor-side-menu"
      data-touch={large ? "true" : undefined}
      ref={floating.refs.setFloating}
      style={{
        ...floating.floatingStyles,
        // Until it has a position, it would cover whatever is now at its
        // old one, such as the arrow of a toggle.
        visibility: floating.isPositioned ? undefined : "hidden",
      }}
    >
      {!large && addBlock}
      <DropdownMenu
        modal={false}
        open={open}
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
            const drawn: unknown = floating.middlewareData.drawnBlock?.id;
            const target = typeof drawn === "string" ? drawn : id;
            setMeantBlock(editor, target);
            // Otherwise an embedded page would take the pointer during a drag.
            event.currentTarget.setPointerCapture(event.pointerId);
            setPress({
              id: target,
              pointerId: event.pointerId,
              x: event.clientX,
              y: event.clientY,
            });
          }}
          onKeyDown={() => {
            if (!press) consumedClick.current = false;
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
                aria-pressed={drag ? true : undefined}
                variant="ghost"
                size="icon-sm"
                className={
                  drag?.copy
                    ? "cursor-copy"
                    : "cursor-grab active:cursor-grabbing"
                }
                // A long press with a finger can start the browser's drag.
                onDragStart={(event) => event.preventDefault()}
              >
                {renderHandle ?? <GripVertical />}
              </Button>
            </EditorHint>
          }
        />
        <DropdownMenuContent
          data-tiptap-controls=""
          data-tiptap-owner={editor.instanceId}
          finalFocus={() => {
            return dragClosedMenu.current ? false : restoreEditorFocus(editor);
          }}
        >
          <DropdownMenuGroup>
            {renderMenu({
              blockId: selectedBlocks(editor.state).length > 1 ? undefined : id,
              editor,
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
