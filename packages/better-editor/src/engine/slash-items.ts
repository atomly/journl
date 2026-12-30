import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import type { ComponentType } from "react";
import type { BlockIcon, DocumentDefinition } from "../spec/types";
import { blockEntries } from "./block-entries";
import { createEditorId } from "./id";
import { applySlashChoice, type SlashQuery, slashKey } from "./suggestions";
import { asOneStep } from "./undo-step";

export type SlashMenuItem = {
  id: string;
  title: string;
  keywords?: string;
  group?: string;
  /** An icon as data, or a component such as one from `lucide-react`. */
  icon?: BlockIcon | ComponentType<{ className?: string }>;
  /** What to type instead of choosing this item. The menu shows it. */
  shortcut?: string;
  /** Leave the item out until something is typed after the `/`. */
  onlyWhenTyped?: boolean;
  disabled?: boolean;
  run: (context: {
    editor: Editor;
    createId: () => string;
    range: { from: number; to: number };
    transaction: Transaction;
  }) => Transaction | null;
};
export type SlashItemSource =
  | readonly SlashMenuItem[]
  | ((
      query: string,
      context: { editor: Editor; signal: AbortSignal },
    ) => readonly SlashMenuItem[] | Promise<readonly SlashMenuItem[]>);
type Collection = {
  /** Without a menu, a typed command stays text. */
  enabled: boolean;
  items: readonly SlashMenuItem[];
  query?: string;
  from?: number;
  onError?: (error: unknown) => void;
};
const collections = new WeakMap<Editor, Collection>();
const blockItems = new WeakMap<DocumentDefinition, readonly SlashMenuItem[]>();
/** One item for each block that a definition offers. */
export function defaultSlashItems(
  definition: DocumentDefinition,
): readonly SlashMenuItem[] {
  let items = blockItems.get(definition);
  if (!items) {
    items = blockEntries(definition).map((entry) => ({
      group: entry.group,
      icon: entry.icon,
      id: `${entry.type}:${entry.title}`,
      keywords: entry.keywords?.join(" "),
      onlyWhenTyped: entry.onlyWhenTyped,
      run: ({ editor, createId }) =>
        applySlashChoice(editor.state, entry, createId),
      shortcut: entry.shortcut,
      title: entry.title,
    }));
    blockItems.set(definition, items);
  }
  return items;
}
export function slashMenuEnabled(editor: Editor) {
  return collections.get(editor)?.enabled ?? false;
}
export function matchingSlashItems(
  editor: Editor,
  query: Pick<SlashQuery, "query" | "from">,
): readonly SlashMenuItem[] {
  const collection = collections.get(editor);
  if (
    collection?.query !== undefined &&
    (collection.query !== query.query || collection.from !== query.from)
  )
    return [];
  if (collection?.query !== undefined) return collection.items;
  const items = collection?.items ?? [];
  if (!query.query) return items.filter((item) => !item.onlyWhenTyped);
  return items.filter((item) =>
    `${item.title} ${item.keywords ?? ""} ${item.shortcut ?? ""}`
      .toLowerCase()
      .includes(query.query.toLowerCase()),
  );
}
/** Configuration stays outside document state and applies only to this editor. */
export function setSlashItems(
  editor: Editor,
  collection: Collection | undefined,
) {
  if (editor.isDestroyed) return;
  if (collection) {
    const ids = new Set<string>();
    for (const item of collection.items) {
      if (!item.id || ids.has(item.id))
        throw new Error("Slash menu items require unique nonempty IDs");
      ids.add(item.id);
    }
    collections.set(editor, collection);
  } else collections.delete(editor);
  editor.view.dispatch(editor.state.tr.setMeta(slashKey, { refresh: true }));
}
export function executeSlashItem(
  editor: Editor,
  id: string,
  createId: () => string = () => createEditorId(),
) {
  if (editor.isDestroyed || !editor.isEditable) return false;
  const query = slashKey.getState(editor.state);
  const item = query?.items.find((candidate) => candidate.id === id);
  if (!query || !item || item.disabled || editor.view.composing) return false;
  try {
    const transaction = item.run({
      createId,
      editor,
      range: query,
      transaction: editor.state.tr.delete(query.from, query.to),
    });
    if (!transaction) return false;
    editor.view.dispatch(
      asOneStep(transaction)
        .setMeta(slashKey, { dismiss: true })
        .scrollIntoView(),
    );
    editor.view.focus();
    return true;
  } catch (error) {
    collections.get(editor)?.onError?.(error);
    return false;
  }
}
