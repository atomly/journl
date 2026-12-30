"use client";

import { selectedBlock } from "@acme/better-editor/engine/commands";
import { changeBlockType } from "@acme/better-editor/engine/writing";
import {
  BlockTypeItems,
  BlockTypeName,
  blockTypes,
} from "@acme/better-editor/ui/block-types";
import {
  EditorToolbarControl,
  restoreEditorFocus,
} from "@acme/better-editor/ui/controls";
import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
import { useEditorEditable } from "@acme/better-editor/ui/use-editor-editable";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { useIsMobile } from "@acme/ui/use-mobile";
import type { Editor } from "@tiptap/core";
import { ChevronDown } from "lucide-react";

/** The toolbar's button that shows and changes the type of the selection. */
export function BlockTypeMenu({ editor }: { editor: Editor }) {
  const editable = useEditorEditable(editor);
  const mobile = useIsMobile();
  const selection = useEditorSelector((instance) => {
    if (instance.isDestroyed) return undefined;
    return {
      ...blockTypes(instance.state),
      enabled: Boolean(
        selectedBlock(instance.state)?.node.firstChild?.isTextblock,
      ),
    };
  }, editor);
  const { choices = [], current } = selection ?? {};
  const disabled = !editable || !selection?.enabled || !choices.length;
  return (
    <DropdownMenu modal={false}>
      <EditorToolbarControl
        label="Turn into a different block type"
        disabled={disabled}
      >
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={
                current ? `Block type: ${current.title}` : "Block type"
              }
              className="px-2.5 font-normal"
              disabled={disabled}
              variant="ghost"
              onMouseDown={(event) => event.preventDefault()}
            >
              {current ? <BlockTypeName {...current} /> : "Block"}
              <ChevronDown className="text-muted-foreground" />
            </Button>
          }
        />
      </EditorToolbarControl>
      <DropdownMenuContent
        className="max-h-[min(26rem,var(--available-height))]"
        data-tiptap-controls=""
        data-tiptap-owner={editor.instanceId}
        // Keeps the keyboard of a phone open.
        onFocusCapture={(event) => {
          const from = event.relatedTarget;
          if (mobile && from instanceof HTMLElement && from.isContentEditable)
            from.focus({ preventScroll: true });
        }}
        finalFocus={() => restoreEditorFocus(editor)}
      >
        <BlockTypeItems
          choices={choices}
          current={current}
          onChoose={({ props, type }) => {
            if (editor.isDestroyed) return;
            const tr = changeBlockType(editor.state, type, props);
            if (tr) editor.view.dispatch(tr);
            editor.view.focus();
          }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
