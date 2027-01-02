"use client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { type ReactNode, useEffect, useState } from "react";
import { blockBodyAtPointer } from "../engine/block-hit-test";
import { hasBlockSelection } from "../engine/block-selection";
import { selectedBlock } from "../engine/commands";
import { blockAt } from "../engine/identity";
import { setMeantBlock } from "../engine/meant-block";
import { lastPress } from "../engine/page-pointer";
import { BlockMenuTarget } from "./block-menu";
import { restoreEditorFocus } from "./controls";
import { useEditorInstance } from "./editor-root";
import { useHoldMeantBlock, useMeantBlock } from "./use-meant-block";
import { useMenuKeys } from "./use-menu-keys";

/** Context actions do not replace native link, selected-text, touch or pen menus. */
export function EditorContextMenu({
  editor: explicit,
  renderMenu,
}: {
  editor?: Editor;
  renderMenu: (target: { editor: Editor; blockId: string }) => ReactNode;
}) {
  const editor = useEditorInstance(explicit);
  const [context, setContext] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const meant = useMeantBlock(editor);
  useHoldMeantBlock(editor, context !== null);
  useMenuKeys(editor, context !== null);
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const show = (
      event: MouseEvent | KeyboardEvent,
      target: Element,
      keyboard: boolean,
    ) => {
      if (
        !editor.isEditable ||
        (!keyboard && lastPress() !== "mouse") ||
        target.closest("a[href],button,input,select,textarea") ||
        (!editor.state.selection.empty &&
          !(editor.state.selection instanceof NodeSelection) &&
          !hasBlockSelection(editor.state))
      )
        return;
      const clicked = target.closest<HTMLElement>("[data-block-id]");
      // Beside a nested block, the click is on the block around it.
      const beside =
        "clientY" in event
          ? blockBodyAtPointer(dom, target, event.clientY)
          : undefined;
      const pointed =
        !clicked || clicked.contains(beside ?? null)
          ? beside?.closest<HTMLElement>("[data-block-id]")
          : clicked;
      const id = keyboard
        ? selectedBlock(editor.state)?.id
        : pointed?.dataset.blockId;
      if (!id) return;
      setMeantBlock(editor, id);
      const block = blockAt(editor.state.doc, id);
      const element = editor.view.nodeDOM(block.pos);
      const rect =
        element instanceof Element
          ? element.getBoundingClientRect()
          : undefined;
      event.preventDefault();
      setContext({
        id,
        x: "clientX" in event ? event.clientX : (rect?.left ?? 0),
        y: "clientY" in event ? event.clientY : (rect?.top ?? 0),
      });
    };
    const contextmenu = (event: MouseEvent) => {
      if (event.target instanceof Element) show(event, event.target, false);
    };
    const keyboard = (event: KeyboardEvent) => {
      if (
        (event.key === "ContextMenu" ||
          (event.shiftKey && event.key === "F10")) &&
        event.target instanceof Element
      )
        show(event, event.target, true);
    };
    dom.addEventListener("contextmenu", contextmenu);
    dom.addEventListener("keydown", keyboard);
    return () => {
      dom.removeEventListener("contextmenu", contextmenu);
      dom.removeEventListener("keydown", keyboard);
    };
  }, [editor]);
  // A deleted block takes its menu with it.
  if (context && context.id !== meant) setContext(null);
  if (!editor || !context) return null;
  return (
    <DropdownMenu
      open
      modal={false}
      onOpenChange={(open) => {
        if (!open) setContext(null);
      }}
    >
      <DropdownMenuTrigger
        aria-label="Context block actions"
        tabIndex={-1}
        style={{
          height: 1,
          left: context.x,
          opacity: 0,
          pointerEvents: "none",
          position: "fixed",
          top: context.y,
          width: 1,
        }}
      />
      <DropdownMenuContent
        data-tiptap-controls=""
        data-tiptap-owner={editor.instanceId}
        finalFocus={() => {
          return restoreEditorFocus(editor);
        }}
      >
        <DropdownMenuGroup>
          <BlockMenuTarget blockId={context.id} editor={editor}>
            {renderMenu({ blockId: context.id, editor })}
          </BlockMenuTarget>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
