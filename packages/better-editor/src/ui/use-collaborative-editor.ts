"use client";

import type { CollaborativeDocument } from "../engine/collaboration";
import { createCollaborativeEditor } from "../engine/editor";
import type { DocumentDefinition } from "../spec/types";
import { type EditorViewOptions, useEditorEngine } from "./use-editor-engine";

export type UseCollaborativeEditorOptions<D extends DocumentDefinition> =
  EditorViewOptions & {
    document: CollaborativeDocument<D>;
  };

/**
 * Bind a view to a session's document. Replacing the document recreates only
 * the view. The session retains its pending changes and owns its lifetime.
 * If the old view had focus, the new one takes it, with the caret in the same
 * block, or at the end if the new document does not have that block. The new
 * view shows and takes focus in one commit, so keys typed right after the
 * switch reach it.
 */
export function useCollaborativeEditor<const D extends DocumentDefinition>({
  document,
  ...options
}: UseCollaborativeEditorOptions<D>) {
  return useEditorEngine(
    { ...options, definition: document.definition },
    (config) => createCollaborativeEditor({ ...config, document }),
    document,
  );
}
