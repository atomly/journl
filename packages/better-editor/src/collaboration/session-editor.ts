import type { Editor } from "@tiptap/core";
import type { Replica } from "../engine/collaboration";
import { type EditorViewOptions, mountEditor } from "../engine/mount-editor";
import type { DocumentDefinition } from "../spec/types";

export type SessionEditorOptions<D extends DocumentDefinition> =
  EditorViewOptions & { document: Replica<D> };

/** Show and edit the document of a session. */
export function createSessionEditor<const D extends DocumentDefinition>({
  document,
  ...options
}: SessionEditorOptions<D>): Editor {
  return mountEditor({
    ...options,
    collaboration: document.extension,
    definition: document.definition,
  });
}
