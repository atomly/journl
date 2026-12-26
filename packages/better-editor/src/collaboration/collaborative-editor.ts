import type { Editor } from "@tiptap/core";
import { isPaused, lockEditing } from "../engine/editable";
import { type EditorViewOptions, mountEditor } from "../engine/mount-editor";
import type { DocumentDefinition } from "../spec/types";
import type { CollaborativeDocument } from "./collaborative-document";
import { liveOf } from "./live-document";

export type CollaborativeEditorOptions<D extends DocumentDefinition> =
  EditorViewOptions & { document: CollaborativeDocument<D> };

const openEditors = new Set<Editor>();

/** The open notes of all documents that can't be edited now. */
export const pausedEditors = () => [...openEditors].filter(isPaused);

/**
 * Show and edit a document from `createCollaborativeDocument`.
 *
 * It follows other writers until you destroy it. The document still sends its
 * edits after that. If the edits are discarded, the editor becomes read-only.
 * Create the document and the editor again to go on.
 *
 * @throws If the document cannot be read.
 */
export function createCollaborativeEditor<const D extends DocumentDefinition>({
  document,
  ...options
}: CollaborativeEditorOptions<D>): Editor {
  const live = liveOf(document);
  const editor = mountEditor({
    ...options,
    collaboration: live.doc.extension,
    definition: document.definition,
  });
  openEditors.add(editor);
  // Nothing sends what is typed after a discard.
  const stop = () => void lockEditing(editor, "unsaved");
  if (live.ended) stop();
  const stopListening = live.onDiscard(stop);
  const stopFollowing = live.sync();
  editor.on("destroy", () => {
    openEditors.delete(editor);
    stopListening();
    stopFollowing();
  });
  return editor;
}
