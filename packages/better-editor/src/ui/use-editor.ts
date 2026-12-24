"use client";

import { createEditor, type EditorOptions } from "../engine/editor";
import type { DocumentDefinition } from "../spec/types";
import { type ReactEditorOptions, useEditorEngine } from "./use-editor-engine";

export type UseEditorOptions<D extends DocumentDefinition> =
  ReactEditorOptions &
    Pick<EditorOptions<D>, "definition" | "initialBlocks" | "onCommit">;

/**
 * Edit blocks that you save yourself. Render the editor with `EditorContent`.
 *
 * It reads `initialBlocks` once, so use a React key per draft. Finish pending
 * writes before changing the key. `error` is set if the blocks cannot be read,
 * and editing stops.
 */
export function useEditor<const D extends DocumentDefinition>(
  options: UseEditorOptions<D>,
) {
  return useEditorEngine(options, (view, callbacks, onError) =>
    createEditor({
      ...view,
      definition: options.definition,
      initialBlocks: options.initialBlocks,
      onCommit: (blocks, operations) =>
        callbacks.current.onCommit?.(blocks, operations),
      onError,
    }),
  );
}
