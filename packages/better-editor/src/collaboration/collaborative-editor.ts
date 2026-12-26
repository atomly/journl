import type { Editor } from "@tiptap/core";
import type { Replica } from "../engine/collaboration";
import { type EditorViewOptions, mountEditor } from "../engine/mount-editor";
import type { DocumentDefinition } from "../spec/types";

export type CollaborativeEditorOptions<D extends DocumentDefinition> =
  EditorViewOptions & { document: Replica<D> };

/** Show and edit the document of a session. */
export function createCollaborativeEditor<const D extends DocumentDefinition>({
  document,
  ...options
}: CollaborativeEditorOptions<D>): Editor {
  return mountEditor({
    ...options,
    collaboration: document.extension,
    definition: document.definition,
  });
}
