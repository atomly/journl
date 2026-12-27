"use client";

import { createEditorId } from "@acme/better-editor/engine/id";
import {
  EditorHint,
  EditorMenuItem,
  restoreEditorFocus,
} from "@acme/better-editor/ui/controls";
import { useEditorEditable } from "@acme/better-editor/ui/use-editor-editable";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Button as SurfaceButton } from "@base-ui/react/button";
import { NodeSelection } from "@tiptap/pm/state";
import { MoreHorizontal } from "lucide-react";
import { referenceDisplays } from "./reference-display";
import type { ReferenceActionTarget } from "./reference-views";
import { convertReference, referenceDisplayAllowed } from "./references";

/**
 * The "…" button of a reference, to show it in another way. While the note is
 * locked it only turns pale, so that nothing beside it moves.
 */
export function ReferenceActions({
  editor,
  node,
  getPos,
  withinTable,
  props,
}: ReferenceActionTarget) {
  const editable = useEditorEditable(editor);
  const change = (display: Parameters<typeof convertReference>[1]) => {
    const pos = getPos();
    if (pos === undefined) return;
    const state = editor.state;
    editor.view.dispatch(
      state.tr.setSelection(NodeSelection.create(state.doc, pos)),
    );
    const tr = convertReference(editor.state, display, () => createEditorId());
    if (tr) editor.view.dispatch(tr);
    editor.view.focus();
  };
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        disabled={!editable}
        render={
          <EditorHint label="Display as">
            <SurfaceButton
              type="button"
              className="content-reference-action"
              aria-label="Reference actions"
              disabled={!editable}
            >
              <MoreHorizontal />
            </SurfaceButton>
          </EditorHint>
        }
      />
      <DropdownMenuContent
        data-tiptap-controls=""
        data-tiptap-owner={editor.instanceId}
        finalFocus={() => {
          return restoreEditorFocus(editor);
        }}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>Display as</DropdownMenuLabel>
          {referenceDisplays
            .filter(
              ({ type }) =>
                type !== node.type.name &&
                referenceDisplayAllowed(type, props.targetKind, withinTable),
            )
            .map(({ type, label, hint }) => (
              <EditorMenuItem
                key={type}
                disabled={!editable}
                hint={hint}
                onClick={() => change(type)}
              >
                {label}
              </EditorMenuItem>
            ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
