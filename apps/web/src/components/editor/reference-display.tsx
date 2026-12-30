"use client";

import { selectedBlock } from "@acme/better-editor/engine/commands";
import { createEditorId } from "@acme/better-editor/engine/id";
import { captureLink } from "@acme/better-editor/engine/links";
import {
  BlockMenuItem,
  BlockMenuSection,
} from "@acme/better-editor/ui/block-menu";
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
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import type { Editor } from "@tiptap/core";
import { type EditorState, TextSelection } from "@tiptap/pm/state";
import {
  AppWindow,
  AtSign,
  ChevronDown,
  CreditCard,
  Link,
  Shapes,
} from "lucide-react";
import { convertReference, referenceDisplayAllowed } from "./references";

export type InsertReference = (
  url: string,
  label?: string,
  display?: "contentReference" | "referenceCard",
) => void;
export const referenceDisplays = [
  {
    hint: "Plain linked text",
    icon: <Link />,
    label: "Link",
    type: "link",
  },
  {
    hint: "Inline mention",
    icon: <AtSign />,
    label: "Mention",
    type: "contentReference",
  },
  {
    hint: "Title and description",
    icon: <CreditCard />,
    label: "Card",
    type: "referenceCard",
  },
  {
    hint: "Embedded content",
    icon: <AppWindow />,
    label: "Embedded content",
    type: "contentEmbed",
  },
] as const;

function referenceContext(state: EditorState) {
  const at = state.doc.nodeAt(state.selection.from);
  const reference =
    at?.type.name === "betterEditorBlock"
      ? selectedBlock(state)?.node.firstChild
      : at;
  const isReference =
    reference &&
    ["contentReference", "referenceCard", "contentEmbed"].includes(
      reference.type.name,
    );
  const link = !isReference && captureLink(state);
  const inTable = selectedBlock(state)?.node.firstChild?.type.name === "table";
  return {
    blockId: selectedBlock(state)?.id,
    inTable,
    isReference,
    link,
    reference,
  };
}

/** Shared language and eligibility for every link/reference surface. */
export function ReferenceDisplayItems({
  editor,
  insertReference,
}: {
  editor: Editor;
  insertReference?: InsertReference;
}) {
  const editable = useEditorEditable(editor);
  const context = useEditorSelector(
    (instance) => referenceContext(instance.state),
    editor,
  );
  if (!context) return null;
  const { isReference, reference, link, inTable } = context;
  if (!isReference && !(link && insertReference)) return null;
  return (
    <BlockMenuSection icon={<Shapes />} label="Display as">
      {referenceDisplays
        .filter(
          ({ type }) =>
            referenceDisplayAllowed(
              type,
              isReference ? reference?.attrs.props?.targetKind : "external",
              inTable,
            ) &&
            (isReference ||
              type === "contentReference" ||
              type === "referenceCard"),
        )
        .map(({ type, label, hint, icon }) => (
          <BlockMenuItem
            key={type}
            current={isReference ? type === reference?.type.name : false}
            hint={hint}
            icon={icon}
            disabled={!editable}
            onSelect={() => {
              if (editor.isDestroyed || !editor.isEditable) return;
              const current = referenceContext(editor.state);
              if (
                current.blockId !== context.blockId ||
                Boolean(current.isReference) !== Boolean(isReference) ||
                !referenceDisplayAllowed(
                  type,
                  current.isReference
                    ? current.reference?.attrs.props?.targetKind
                    : "external",
                  current.inTable,
                )
              )
                return;
              if (
                link &&
                current.link &&
                current.link.href === link.href &&
                insertReference &&
                (type === "contentReference" || type === "referenceCard")
              ) {
                editor.view.dispatch(
                  editor.state.tr.setSelection(
                    TextSelection.create(
                      editor.state.doc,
                      current.link.from,
                      current.link.to,
                    ),
                  ),
                );
                insertReference(current.link.href, current.link.label, type);
              } else if (
                current.isReference &&
                current.reference?.attrs.props?.url ===
                  reference?.attrs.props?.url
              ) {
                const tr = convertReference(editor.state, type, () =>
                  createEditorId(),
                );
                if (tr) editor.view.dispatch(tr.scrollIntoView());
              }
            }}
          >
            {label}
          </BlockMenuItem>
        ))}
    </BlockMenuSection>
  );
}

export function ReferenceDisplayControl({
  editor,
  insertReference,
}: {
  editor: Editor;
  insertReference: InsertReference;
}) {
  const editable = useEditorEditable(editor);
  const available = useEditorSelector((instance) => {
    const context = referenceContext(instance.state);
    return Boolean(context.link || context.isReference);
  }, editor);
  if (!available) return null;
  return (
    <DropdownMenu modal={false}>
      <EditorToolbarControl label="Display as" disabled={!editable}>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              onMouseDown={(event) => event.preventDefault()}
            >
              Display as
              <ChevronDown className="size-4" />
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
          <ReferenceDisplayItems
            editor={editor}
            insertReference={insertReference}
          />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
