import { closeHistory } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";

/** Shared keys keep metadata producers and consumers aligned. */
export const TABLE_EXTENSION_META = "better-editor-table-extension";
export const TOGGLE_BLOCK_META = "better-editor-toggle-block";

export const CLOSE_HISTORY_META = "better-editor-close-history";

/** Keep structural edits separate from typing with either history backend. */
export function closeEditorHistory(tr: Transaction) {
  return closeHistory(tr).setMeta(CLOSE_HISTORY_META, true);
}
