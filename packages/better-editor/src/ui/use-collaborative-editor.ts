"use client";

import { useEffect } from "react";
import type { CollaborativeDocument } from "../collaboration/collaborative-document";
import { createCollaborativeEditor } from "../collaboration/collaborative-editor";
import { reportStopped } from "../collaboration/live-document";
import type { DocumentDefinition } from "../spec/types";
import { type ReactEditorOptions, useEditorEngine } from "./use-editor-engine";

export type UseCollaborativeEditorOptions<D extends DocumentDefinition> =
  ReactEditorOptions & {
    document: CollaborativeDocument<D>;
  };

/**
 * Show and edit a document from `useCollaborativeDocument`. Render the editor
 * with `EditorContent`.
 *
 * Passing another document replaces only the view. The one before it still
 * sends its edits. If the old view had focus, the new one takes it, with the
 * caret in the same block, or at the end if the new document does not have
 * that block. The new view shows and takes focus in one commit, so keys typed
 * right after the switch reach it.
 *
 * `error` is set if the document cannot be read. The save state says so too.
 */
export function useCollaborativeEditor<const D extends DocumentDefinition>({
  document,
  ...options
}: UseCollaborativeEditorOptions<D>) {
  const view = useEditorEngine(
    { ...options, definition: document.definition },
    (view) => createCollaborativeEditor({ ...view, document }),
    document,
  );
  const failed = view.error !== undefined;
  useEffect(() => {
    if (failed) return reportStopped(document);
  }, [document, failed]);
  return view;
}
