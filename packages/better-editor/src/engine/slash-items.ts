import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { createEditorId } from "./id";
import {
  applySlashChoice,
  blockChoices,
  type SlashQuery,
  slashKey,
} from "./suggestions";

export type SlashMenuItem = {
  id: string;
  title: string;
  keywords?: string;
  group?: string;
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
let defaults: readonly SlashMenuItem[] | undefined;
/**
 * One item for each type of block. Headings below level 3 only show up while
 * typing, to keep the first list short.
 */
export function defaultSlashItems(): readonly SlashMenuItem[] {
  defaults ??= blockChoices.map((choice) => ({
    group: choice.group,
    id: `${choice.type}:${choice.title}`,
    keywords: choice.aliases,
    onlyWhenTyped: Number(choice.props?.level ?? 1) > 3,
    run: ({ editor, createId }) =>
      applySlashChoice(editor.state, choice, createId),
    shortcut: choice.shortcut,
    title: choice.title,
  }));
  return defaults;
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
  if (
    !query ||
    !item ||
    item.disabled ||
    !editor.isEditable ||
    editor.view.composing
  )
    return false;
  try {
    const transaction = item.run({
      createId,
      editor,
      range: query,
      transaction: editor.state.tr.delete(query.from, query.to),
    });
    if (!transaction) return false;
    editor.view.dispatch(
      transaction.setMeta(slashKey, { dismiss: true }).scrollIntoView(),
    );
    editor.view.focus();
    return true;
  } catch (error) {
    collections.get(editor)?.onError?.(error);
    return false;
  }
}
