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
