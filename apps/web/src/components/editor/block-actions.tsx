"use client";

import {
  canIndentBlock,
  duplicateSelectedBlock,
  indentBlock,
  selectedBlock,
  selectedBlocks,
} from "@acme/better-editor/engine/commands";
import { createEditorId } from "@acme/better-editor/engine/id";
import { blockAt } from "@acme/better-editor/engine/identity";
import {
  canSetBlockProperties,
  changeBlockType,
  moveSelectedBlock,
  removeSelectedBlock,
  setBlockProperties,
} from "@acme/better-editor/engine/writing";
import { EditorMenuItem } from "@acme/better-editor/ui/controls";
import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
import { useEditorEditable } from "@acme/better-editor/ui/use-editor-editable";
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@acme/ui/dropdown-menu";
import type { Editor } from "@tiptap/core";
import { NodeSelection, type Transaction } from "@tiptap/pm/state";
import { Redo2, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { copyTextToClipboard } from "~/lib/clipboard";
import { BlockTypeItems, blockTypes } from "./block-type-menu";
import type { DocumentEditorServices } from "./document-editor-services";
import {
  type ColorKind,
  colorKinds,
  colorSample,
  editorColors,
} from "./editor-colors";

/** The menu of one of several selected blocks works on all of them. */
function targetBlockState(base: Editor["state"], blockId?: string) {
  if (!blockId) return base;
  const selected = selectedBlocks(base);
  if (selected.length > 1 && selected.some(({ id }) => id === blockId))
    return base;
  try {
    const target = blockAt(base.doc, blockId);
    return base.apply(
      base.tr.setSelection(NodeSelection.create(base.doc, target.pos)),
    );
  } catch {
    return null;
  }
}

export function BlockActions({
  editor,
  blockId,
  services = {},
  includeFormatting = true,
  includeDelete = true,
}: {
  editor: Editor;
  blockId?: string;
  services?: DocumentEditorServices;
  includeFormatting?: boolean;
  includeDelete?: boolean;
}) {
  const editable = useEditorEditable(editor);
  const capabilities = useEditorSelector((instance) => {
    const state = targetBlockState(instance.state, blockId);
    return {
      colors: colorKinds.filter(
        ({ name }) => state && canSetBlockProperties(state, { [name]: "red" }),
      ),
      count: state ? selectedBlocks(state).length : 0,
      indent: Boolean(instance.isEditable && state && canIndentBlock(state)),
      outdent: Boolean(
        instance.isEditable && state && canIndentBlock(state, true),
      ),
      redo: instance.isEditable && instance.can().redo(),
      table:
        state && selectedBlock(state)?.node.firstChild?.type.name === "table",
      types: state && blockTypes(state),
      undo: instance.isEditable && instance.can().undo(),
    };
  }, editor);
  const targetState = () => targetBlockState(editor.state, blockId);
  const execute = (command: (state: Editor["state"]) => Transaction | null) => {
    const target = targetState();
    if (editor.isDestroyed || !editor.isEditable || !target) return;
    const tr = command(target);
    if (tr) editor.view.dispatch(tr.scrollIntoView());
    editor.view.focus();
  };
  if (!capabilities?.count) return null;
  const several = capabilities.count > 1;
  const run = (direction?: -1 | 1) =>
    execute((state) =>
      direction
        ? moveSelectedBlock(state, direction)
        : removeSelectedBlock(state, () => createEditorId()),
    );
  return (
    <>
      {includeFormatting && (
        <>
          <EditorMenuItem
            hint="Indent"
            shortcut="Tab"
            disabled={!editable || !capabilities.indent}
            onClick={() => execute((state) => indentBlock(state))}
          >
            Indent
          </EditorMenuItem>
          <EditorMenuItem
            hint="Outdent"
            shortcut="Shift-Tab"
            disabled={!editable || !capabilities.outdent}
            onClick={() => execute((state) => indentBlock(state, true))}
          >
            Outdent
          </EditorMenuItem>
          <DropdownMenuSeparator />
          <Submenu
            disabled={!editable || !capabilities.types?.choices.length}
            editor={editor}
            label="Turn into"
          >
            {capabilities.types && (
              <BlockTypeItems
                {...capabilities.types}
                onChoose={({ props, type }) =>
                  execute((state) => changeBlockType(state, type, props))
                }
              />
            )}
          </Submenu>
          <BlockColors
            disabled={!editable}
            editor={editor}
            kinds={capabilities.colors}
            onChoose={(name, color) =>
              execute((state) =>
                setBlockProperties(state, {
                  [name]: color === "default" ? undefined : color,
                }),
              )
            }
          />
          <DropdownMenuSeparator />
        </>
      )}
      <EditorMenuItem
        hint="Duplicate"
        shortcut="Mod-d"
        onClick={() =>
          execute((state) =>
            duplicateSelectedBlock(state, () => createEditorId()),
          )
        }
      >
        {several ? "Duplicate blocks" : "Duplicate block"}
      </EditorMenuItem>
      <EditorMenuItem
        hint="Move up"
        shortcut="Mod-Shift-ArrowUp"
        onClick={() => run(-1)}
      >
        {several ? "Move blocks up" : "Move block up"}
      </EditorMenuItem>
      <EditorMenuItem
        hint="Move down"
        shortcut="Mod-Shift-ArrowDown"
        onClick={() => run(1)}
      >
        {several ? "Move blocks down" : "Move block down"}
      </EditorMenuItem>
      <EditorMenuItem
        hint="Copy block link"
        disabled={!services.getBlockUrl}
        onClick={async () => {
          const target = targetState();
          const id =
            target &&
            (selectedBlock(target)?.id ?? selectedBlocks(target)[0]?.id);
          if (!id) return;
          const url = services.getBlockUrl?.(id);
          if (!url) return;
          try {
            await copyTextToClipboard(url);
          } catch (error) {
            services.onActionError?.(error);
          }
        }}
      >
        Copy block link
      </EditorMenuItem>
      {includeDelete && (
        <EditorMenuItem
          hint={
            several ? "Delete blocks and children" : "Delete block and children"
          }
          variant="destructive"
          onClick={() => run()}
        >
          {several
            ? "Delete blocks"
            : capabilities.table
              ? "Delete table"
              : "Delete block"}
        </EditorMenuItem>
      )}
      <DropdownMenuSeparator />
      <EditorMenuItem
        hint="Undo"
        shortcut="Mod-z"
        disabled={!editable || !capabilities.undo}
        onClick={() => {
          if (editor.isDestroyed || !editor.isEditable) return;
          editor.commands.undo();
          editor.view.focus();
        }}
      >
        <Undo2 />
        Undo
      </EditorMenuItem>
      <EditorMenuItem
        hint="Redo"
        shortcut="Mod-Shift-z"
        disabled={!editable || !capabilities.redo}
        onClick={() => {
          if (editor.isDestroyed || !editor.isEditable) return;
          editor.commands.redo();
          editor.view.focus();
        }}
      >
        <Redo2 />
        Redo
      </EditorMenuItem>
    </>
  );
}

/** A submenu that belongs to this editor, so opening it keeps the selection. */
function Submenu({
  children,
  disabled,
  editor,
  label,
}: {
  children: ReactNode;
  disabled: boolean;
  editor: Editor;
  label: string;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        className="data-disabled:pointer-events-none data-disabled:opacity-50"
        disabled={disabled}
      >
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        className="max-h-[min(26rem,var(--available-height))] overflow-y-auto"
        data-tiptap-controls=""
        data-tiptap-owner={editor.instanceId}
      >
        {children}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function BlockColors({
  disabled,
  editor,
  kinds,
  onChoose,
}: {
  disabled: boolean;
  editor: Editor;
  kinds: readonly (typeof colorKinds)[number][];
  onChoose: (name: ColorKind, color: string) => void;
}) {
  return (
    <Submenu disabled={disabled || !kinds.length} editor={editor} label="Color">
      {kinds.map(({ label, name, shortLabel }) => (
        <DropdownMenuGroup key={name}>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {editorColors.map((color) => (
            <DropdownMenuItem
              key={color}
              aria-label={`${shortLabel} ${color}`}
              className="capitalize"
              onClick={() => onChoose(name, color)}
            >
              <span
                aria-hidden
                className="flex size-5 items-center justify-center rounded border text-xs"
                style={colorSample(name, color)}
              >
                A
              </span>
              {color}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      ))}
    </Submenu>
  );
}
