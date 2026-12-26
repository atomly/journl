"use client";

import { createCollaborativeEditor } from "../collaboration/collaborative-editor";
import type { Replica } from "../engine/collaboration";
import type { DocumentDefinition } from "../spec/types";
import { type ReactEditorOptions, useEditorEngine } from "./use-editor-engine";

export type UseCollaborativeEditorOptions<D extends DocumentDefinition> =
  ReactEditorOptions & {
    document: Replica<D>;
  };

/**
 * Show and edit the document of a session. Render the editor with
 * `EditorContent`.
 *
 * Passing another document replaces only the view. The session
 * still sends its edits. If the old view had focus, the new one takes it, with the
 * caret in the same block, or at the end if the new document does not have
 * that block. The new view shows and takes focus in one commit, so keys typed
 * right after the switch reach it.
 *
 * `error` is set if the document cannot be read.
 */
export function useCollaborativeEditor<const D extends DocumentDefinition>({
  document,
  ...options
}: UseCollaborativeEditorOptions<D>) {
  return useEditorEngine(
    { ...options, definition: document.definition },
    (view) => createCollaborativeEditor({ ...view, document }),
    document,
  );
}
