"use client";

import {
  indentBlock,
  selectedBlock,
} from "@acme/better-editor/engine/commands";
import { captureLink } from "@acme/better-editor/engine/links";
import { safeEditorUrl } from "@acme/better-editor/engine/schema";
import {
  setBlockProperties,
  setTextColor,
} from "@acme/better-editor/engine/writing";
import {
  EditorHint,
  EditorMenuItem,
  EditorToolbarControl,
  restoreEditorFocus,
} from "@acme/better-editor/ui/controls";
import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
import { EditorToolbar } from "@acme/better-editor/ui/editor-toolbar";
import { LinkMenu } from "@acme/better-editor/ui/link-menu";
import { MarkButton } from "@acme/better-editor/ui/mark-button";
import { EditorToolbarSeparator } from "@acme/better-editor/ui/toolbar-separator";
import { useEditorEditable } from "@acme/better-editor/ui/use-editor-editable";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@acme/ui/popover";
import { TooltipProvider } from "@acme/ui/tooltip";
import { Button as SurfaceButton } from "@base-ui/react/button";
import type { Editor } from "@tiptap/core";
import {
  type EditorState,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import {
  AlignLeft,
  Bold,
  Code,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  MoreHorizontal,
  Paintbrush,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { BlockActions } from "./block-actions";
import { BlockTypeMenu } from "./block-type-menu";
import type { DocumentEditorServices } from "./document-editor-services";
import { colorKinds, colorSample, editorColors } from "./editor-colors";
import {
  type InsertReference,
  ReferenceDisplayControl,
  ReferenceDisplayItems,
} from "./reference-display";
import { DocumentTableMenu } from "./table-menu";

function EditorTool({
  label,
  shortcut,
  children,
  active,
  onClick,
  disabled = false,
}: {
  label: string;
  shortcut?: string;
  children: ReactNode;
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <EditorToolbarControl label={label} shortcut={shortcut} disabled={disabled}>
      <Button
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        variant="ghost"
        size="icon"
        onMouseDown={(event) => event.preventDefault()}
        onClick={onClick}
      >
        {children}
      </Button>
    </EditorToolbarControl>
  );
}

export function DocumentToolbar({
  editor,
  services = {},
  insertReference,
  mode = "floating",
  visibility = "selection",
}: {
  editor: Editor;
  services?: DocumentEditorServices;
  insertReference: InsertReference;
  mode?: "floating" | "sticky" | "inline";
  visibility?: "always" | "selection";
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const editable = useEditorEditable(editor);
  return (
    <TooltipProvider>
      <EditorToolbar
        className="journl-editor-toolbar"
        editor={editor}
        mode={mode}
        visibility={visibility}
        open={linkOpen ? true : undefined}
        onEditorKeyDown={(event) => {
          if (
            (event.metaKey || event.ctrlKey) &&
            event.key.toLowerCase() === "k" &&
            !event.isComposing
          ) {
            event.preventDefault();
            event.stopPropagation();
            setLinkOpen(true);
          }
        }}
      >
        {/* Only the buttons are inert while the note can't be edited. An inert
            bar would ignore a swipe too, and could not be scrolled. */}
        <div
          className="flex shrink-0 items-center gap-1 inert:opacity-50 inert:transition-opacity"
          inert={!editable}
        >
          <EditorToolbarItems
            services={services}
            editor={editor}
            insertReference={insertReference}
            linkOpen={linkOpen}
            onLinkOpenChange={setLinkOpen}
          />
        </div>
      </EditorToolbar>
    </TooltipProvider>
  );
}
export function EditorToolbarItems({
  editor,
  services = {},
  insertReference,
  linkOpen,
  onLinkOpenChange,
}: {
  editor: Editor;
  services?: DocumentEditorServices;
  insertReference: InsertReference;
  linkOpen: boolean;
  onLinkOpenChange: (open: boolean) => void;
}) {
  const editable = useEditorEditable(editor);
  const capabilities = useEditorSelector((instance) => {
    if (instance.isDestroyed) return undefined;
    const body = selectedBlock(instance.state)?.node.firstChild;
    return {
      alignable: Boolean(
        body?.isTextblock &&
          body.type.name !== "quote" &&
          body.type.name !== "codeBlock",
      ),
      formattable:
        instance.state.selection instanceof CellSelection ||
        instance.can().setMark("bold"),
      redo: instance.can().redo(),
      undo: instance.can().undo(),
    };
  }, editor);
  const [colorsOpen, setColorsOpen] = useState(false);
  const dispatch = (create: (state: EditorState) => Transaction | null) => {
    if (editor.isDestroyed || !editor.isEditable) return;
    const tr = create(editor.state);
    if (tr) editor.view.dispatch(tr.scrollIntoView());
    editor.view.focus();
  };
  const formattable = editable && (capabilities?.formattable ?? false);
  const history = (command: "undo" | "redo") => {
    if (editor.isDestroyed || !editor.isEditable) return;
    editor.commands[command]();
    editor.view.focus();
  };
  return (
    <>
      {/* Touch screens have no shortcut for these, so they come first. They
          show up together: if one left on its own, the other would slide under
          the finger of someone who is tapping it. */}
      {(capabilities?.undo || capabilities?.redo) && (
        <>
          <EditorTool
            label="Undo"
            shortcut="Mod-z"
            disabled={!editable || !capabilities.undo}
            onClick={() => history("undo")}
          >
            <Undo2 />
          </EditorTool>
          <EditorTool
            label="Redo"
            shortcut="Mod-Shift-z"
            disabled={!editable || !capabilities.redo}
            onClick={() => history("redo")}
          >
            <Redo2 />
          </EditorTool>
          <EditorToolbarSeparator />
        </>
      )}
      {(
        [
          ["bold", Bold, "Mod-b"],
          ["italic", Italic, "Mod-i"],
          ["underline", Underline, "Mod-u"],
          ["strike", Strikethrough, "Mod-Shift-s"],
          ["code", Code, "Mod-e"],
        ] as const
      ).map(([mark, Icon, shortcut]) => (
        <EditorHint
          key={mark}
          label={mark.charAt(0).toUpperCase() + mark.slice(1)}
          shortcut={shortcut}
        >
          <MarkButton
            editor={editor}
            mark={mark}
            aria-label={mark.charAt(0).toUpperCase() + mark.slice(1)}
            render={<Button variant="ghost" size="icon" />}
          >
            <Icon />
          </MarkButton>
        </EditorHint>
      ))}
      <Popover open={colorsOpen} onOpenChange={setColorsOpen}>
        <EditorToolbarControl
          label="Text color and highlight"
          disabled={!formattable}
        >
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="Colors"
                disabled={!formattable}
                onMouseDown={(event) => event.preventDefault()}
              >
                <Paintbrush />
              </Button>
            }
          />
        </EditorToolbarControl>
        <PopoverContent
          data-tiptap-controls=""
          data-tiptap-owner={editor.instanceId}
          finalFocus={() => {
            return restoreEditorFocus(editor);
          }}
        >
          {colorKinds.map(({ label, name, shortLabel }) => (
            <div key={name}>
              <p className="mb-2 font-medium text-muted-foreground text-xs">
                {label}
              </p>
              <div className="flex flex-wrap gap-1">
                {editorColors.map((value) => (
                  <EditorHint key={value} label={`${label}: ${value}`}>
                    <SurfaceButton
                      type="button"
                      aria-label={`${shortLabel} ${value}`}
                      disabled={!editable}
                      className="flex size-7 items-center justify-center rounded border hover:bg-muted"
                      style={colorSample(name, value)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        dispatch((state) => setTextColor(state, name, value));
                        setColorsOpen(false);
                      }}
                    >
                      A
                    </SurfaceButton>
                  </EditorHint>
                ))}
              </div>
            </div>
          ))}
        </PopoverContent>
      </Popover>
      <EditorToolbarSeparator />
      <DropdownMenu modal={false}>
        <EditorToolbarControl
          label="Text alignment"
          disabled={!editable || !capabilities?.alignable}
        >
          <DropdownMenuTrigger
            render={
              <Button
                aria-label="Text alignment"
                variant="ghost"
                size="icon"
                disabled={!editable || !capabilities?.alignable}
                onMouseDown={(event) => event.preventDefault()}
              >
                <AlignLeft />
              </Button>
            }
          />
        </EditorToolbarControl>
        <DropdownMenuContent
          data-tiptap-controls=""
          data-tiptap-owner={editor.instanceId}
          finalFocus={() => {
            return restoreEditorFocus(editor);
          }}
        >
          <DropdownMenuGroup>
            {["left", "center", "right", "justify"].map((value) => (
              <EditorMenuItem
                hint={`Align text ${value}`}
                disabled={!editable}
                key={value}
                onClick={() =>
                  dispatch((state) =>
                    setBlockProperties(state, {
                      textAlignment: value,
                    }),
                  )
                }
              >
                {value.charAt(0).toUpperCase() + value.slice(1)}
              </EditorMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <EditorTool
        label="Indent"
        shortcut="Tab"
        disabled={!editable}
        onClick={() => dispatch((state) => indentBlock(state))}
      >
        <IndentIncrease />
      </EditorTool>
      <EditorTool
        label="Outdent"
        shortcut="Shift-Tab"
        disabled={!editable}
        onClick={() => dispatch((state) => indentBlock(state, true))}
      >
        <IndentDecrease />
      </EditorTool>
      <BlockTypeMenu editor={editor} />
      <EditorToolbarSeparator />
      <ReferenceDisplayControl
        editor={editor}
        insertReference={insertReference}
      />
      <DropdownMenu modal={false}>
        <EditorToolbarControl label="More actions">
          <DropdownMenuTrigger
            render={
              <Button
                aria-label="More actions"
                variant="ghost"
                size="icon"
                onMouseDown={(event) => event.preventDefault()}
              >
                <MoreHorizontal />
              </Button>
            }
          />
        </EditorToolbarControl>
        <DropdownMenuContent
          data-tiptap-controls=""
          data-tiptap-owner={editor.instanceId}
          finalFocus={() => {
            return restoreEditorFocus(editor);
          }}
        >
          <DropdownMenuGroup>
            <BlockMenuContent
              services={services}
              editor={editor}
              insertReference={insertReference}
              surface="toolbar"
            />
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <LinkMenu
        editor={editor}
        open={linkOpen}
        onOpenChange={onLinkOpenChange}
        inputLabel="Reference URL"
        renderTrigger={
          <EditorHint label="Insert link or reference" shortcut="Mod-k">
            <Button variant="ghost" size="icon" aria-label="Insert link">
              <Link />
            </Button>
          </EditorHint>
        }
      >
        {({ url, editor, restoreSelection, close }) => (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!safeEditorUrl(url)}
            onClick={() => {
              if (
                editor.isDestroyed ||
                !editor.isEditable ||
                !restoreSelection()
              )
                return;
              const existing = captureLink(editor.state);
              if (existing)
                editor.view.dispatch(
                  editor.state.tr.setSelection(
                    TextSelection.create(
                      editor.state.doc,
                      existing.from,
                      existing.to,
                    ),
                  ),
                );
              insertReference(url, existing?.label, "contentReference");
              close();
              editor.view.focus();
            }}
          >
            Insert mention
          </Button>
        )}
      </LinkMenu>
    </>
  );
}

/** Identical block/reference/history actions from the handle and toolbar menus. */
export function BlockMenuContent({
  editor,
  services = {},
  blockId,
  insertReference,
  surface = "block",
}: {
  editor: Editor;
  services?: DocumentEditorServices;
  blockId?: string;
  surface?: "block" | "toolbar";
  insertReference?: InsertReference;
}) {
  return (
    <>
      <DocumentTableMenu editor={editor} />
      {surface === "block" && (
        <ReferenceDisplayItems
          editor={editor}
          insertReference={insertReference}
        />
      )}
      <BlockActions
        services={services}
        editor={editor}
        blockId={blockId}
        includeFormatting={surface === "block"}
        includeDelete={
          selectedBlock(editor.state)?.node.firstChild?.type.name !== "table"
        }
      />
    </>
  );
}
