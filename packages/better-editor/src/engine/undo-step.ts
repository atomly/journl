import type { Transaction } from "@tiptap/pm/state";

/** Marks a change, and the entry in the undo history that has it. */
export const STEP = "better-editor-step";

/**
 * Let one undo take back this change, and nothing that was typed around it.
 *
 * @param step - Changes with the same step are taken back together. Use it for
 *   an action that makes several changes, such as a drag.
 */
export function asOneStep(tr: Transaction, step: string | object = {}) {
  return tr.setMeta(STEP, step);
}

/**
 * The step that a change belongs to. Typing has none.
 *
 * ProseMirror says what was typed, pasted, cut or dropped. Each but the typing
 * is its own step.
 */
export const stepOf = (tr: Transaction): string | object | undefined =>
  tr.getMeta(STEP) ??
  (tr.getMeta("paste") || !["input", undefined].includes(tr.getMeta("uiEvent"))
    ? {}
    : undefined);
