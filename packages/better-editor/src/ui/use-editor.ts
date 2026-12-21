"use client";

import { useState } from "react";
import {
  createDocumentEditor,
  type DefinedEditorOptions,
  retryEditorCommit,
} from "../engine/editor";
import type { DocumentDefinition } from "../spec/types";
import { type EditorViewOptions, useEditorEngine } from "./use-editor-engine";

export type UseEditorOptions<D extends DocumentDefinition> = EditorViewOptions &
  Pick<DefinedEditorOptions<D>, "definition" | "initialBlocks" | "onCommit">;

/** A synchronous save callback failed. The latest draft is still available for retry. */
export type CommitError = { kind: "commit"; cause: unknown };

/**
 * Edit a local draft. Supply initial blocks once and use a React key per draft.
 * Finish pending writes before changing the key. Read failures stop editing.
 */
export function useEditor<const D extends DocumentDefinition>(
  options: UseEditorOptions<D>,
) {
  const [commitError, setCommitError] = useState<CommitError>();
  const view = useEditorEngine(options, (config, callbacks) =>
    createDocumentEditor({
      ...config,
      definition: options.definition,
      initialBlocks: options.initialBlocks,
      onCommit: (blocks, operations) =>
        callbacks.current.onCommit?.(blocks, operations),
      onCommitError: (cause) => setCommitError({ cause, kind: "commit" }),
      onCommitSettled: () => setCommitError(undefined),
    }),
  );
  return {
    ...view,
    error: view.error ?? commitError,
    retryCommit: () =>
      view.editor && !view.error ? retryEditorCommit(view.editor) : false,
  };
}
