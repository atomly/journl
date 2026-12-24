"use client";

import {
  replicaOf,
  type SyncedDocument,
} from "../collaboration/collaborative-document";
import { createCollaborativeEditor } from "../engine/editor";
import type { DocumentDefinition } from "../spec/types";
import { type EditorViewOptions, useEditorEngine } from "./use-editor-engine";

export type UseCollaborativeEditorOptions<D extends DocumentDefinition> =
  EditorViewOptions & {
    document: SyncedDocument<D>;
  };

/**
 * Show and edit a document from `useCollaborativeDocument`.
 *
 * Passing another document replaces only the view. The one before it still
 * sends its edits. If the old view had focus, the new one takes it, with the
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
    (config) =>
      createCollaborativeEditor({ ...config, document: replicaOf(document) }),
    document,
  );
}
