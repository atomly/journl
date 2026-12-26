import { Extension } from "@tiptap/core";
import {
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
} from "@tiptap/pm/state";
import { selectedBlock } from "./commands";
import { defaultBody } from "./compile";
import type { IdFactory } from "./identity";
import {
  executeSlashItem,
  matchingSlashItems,
  type SlashMenuItem,
  slashMenuEnabled,
} from "./slash-items";
import { turnInto } from "./writing";

export type BlockChoice = {
  title: string;
  aliases: string;
  /** The heading that this choice is listed under. */
  group: string;
  type: string;
  props?: Record<string, unknown>;
  /** What to type at the start of a line for the same block. */
  shortcut?: string;
};
const HEADING_LEVELS = [1, 2, 3, 4, 5, 6];

/** The types of block to choose from, in the order of their groups. */
export const blockChoices: BlockChoice[] = [
  {
    aliases: "paragraph plain",
    group: "Text",
    title: "Text",
    type: "paragraph",
  },
  ...HEADING_LEVELS.map((level) => ({
    aliases: `h${level} title`,
    group: "Text",
    props: { isToggleable: false, level },
    shortcut: "#".repeat(level),
    title: `Heading ${level}`,
    type: "heading",
  })),
  {
    aliases: "blockquote",
    group: "Text",
    shortcut: ">",
    title: "Quote",
    type: "quote",
  },
  {
    aliases: "note tip info box",
    group: "Text",
    title: "Callout",
    type: "callout",
  },
  {
    aliases: "todo task",
    group: "Lists",
    props: { checked: false },
    shortcut: "[]",
    title: "Checklist",
    type: "checkListItem",
  },
  {
    aliases: "unordered",
    group: "Lists",
    shortcut: "-",
    title: "Bullet list",
    type: "bulletListItem",
  },
  {
    aliases: "ordered",
    group: "Lists",
    shortcut: "1.",
    title: "Numbered list",
    type: "numberedListItem",
  },
  {
    aliases: "collapse",
    group: "Toggles",
    title: "Toggle list",
    type: "toggleListItem",
  },
  ...HEADING_LEVELS.map((level) => ({
    aliases: `h${level} collapse title`,
    group: "Toggles",
    props: { isToggleable: true, level },
    shortcut: `${"#".repeat(level)}>`,
    title: `Toggle heading ${level}`,
    type: "heading",
  })),
  {
    aliases: "grid rows columns",
    group: "Structure",
    title: "Table",
    type: "table",
  },
  {
    aliases: "horizontal rule",
    group: "Structure",
    shortcut: "---",
    title: "Divider",
    type: "divider",
  },
  {
    aliases: "source codeblock",
    group: "Structure",
    props: { language: "auto" },
    shortcut: "```",
    title: "Code",
    type: "codeBlock",
  },
  {
    aliases: "outline toc index",
    group: "Structure",
    title: "Table of contents",
    type: "tableOfContents",
  },
];
export type SlashQuery = {
  explicit?: boolean;
  items: readonly SlashMenuItem[];
  from: number;
  to: number;
  query: string;
  index: number;
};
export const slashKey = new PluginKey<SlashQuery | null>("better-editor-slash");
export function slashQuery(
  state: EditorState,
): Omit<SlashQuery, "index" | "items"> | null {
  const { selection } = state;
  if (
    !selection.empty ||
    !selection.$from.parent.isTextblock ||
    selection.$from.parent.type.name === "codeBlock" ||
    selection.$from.parent.type.name === "tableParagraph"
  )
    return null;
  const text = selection.$from.parent.textContent;
  if (selection.$from.parentOffset !== text.length) return null;
  const match = /^\/([^\n/]*)$/.exec(text);
  return match
    ? {
        from: selection.$from.start(),
        query: match[1] ?? "",
        to: selection.from,
      }
    : null;
}
export function applySlashChoice(
  state: EditorState,
  choice: BlockChoice,
  createId: IdFactory,
) {
  const query = slashKey.getState(state) ?? slashQuery(state);
  const target = selectedBlock(state);
  if (!query || !target) return null;
  const tr = state.tr.delete(query.from, query.to);
  if (!turnInto(tr, target.id, choice.type, choice.props)) return null;
  // There is no text to write in, so go on below it.
  if (state.schema.nodes[choice.type]?.isAtom) {
    const paragraph = defaultBody(state.schema);
    const wrapper = state.schema.nodes.betterEditorBlock;
    if (!paragraph || !wrapper) return null;
    const current = tr.doc.nodeAt(target.pos);
    if (!current) return null;
    const pos = target.pos + current.nodeSize;
    tr.insert(pos, wrapper.createChecked({ id: createId() }, paragraph));
    tr.setSelection(TextSelection.create(tr.doc, pos + 2));
  }
  return tr.setMeta(slashKey, { dismiss: true }).scrollIntoView();
}
export function suggestionExtension(createId: IdFactory) {
  return Extension.create({
    addProseMirrorPlugins() {
      const editor = this.editor;
      return [
        new Plugin<SlashQuery | null>({
          key: slashKey,
          props: {
            handleDOMEvents: {
              blur(view) {
                view.dispatch(
                  view.state.tr.setMeta(slashKey, { dismiss: true }),
                );
                return false;
              },
            },
            handleKeyDown(view, event) {
              if (
                !view.editable ||
                view.composing ||
                event.isComposing ||
                event.ctrlKey ||
                event.metaKey ||
                event.altKey
              )
                return false;
              const current = slashKey.getState(view.state);
              if (!current) return false;
              if (event.key === "Escape") {
                view.dispatch(
                  view.state.tr.setMeta(slashKey, { dismiss: true }),
                );
                return true;
              }
              if (!current.items.some((item) => !item.disabled)) return false;
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                view.dispatch(
                  view.state.tr.setMeta(slashKey, {
                    direction: event.key === "ArrowDown" ? 1 : -1,
                  }),
                );
                return true;
              }
              if (event.key !== "Enter") return false;
              const choice = current.items[current.index];
              return choice
                ? executeSlashItem(editor, choice.id, createId)
                : false;
            },
          },
          state: {
            apply(tr, previous, _, state) {
              if (!editor.isFocused || !slashMenuEnabled(editor)) return null;
              const meta = tr.getMeta(slashKey);
              const explicit =
                meta?.open ||
                (previous?.explicit &&
                  previous.from === state.selection.$from.start());
              const query =
                explicit &&
                state.selection.empty &&
                state.selection.$from.parent.type.name === "paragraph" &&
                state.selection.$from.parentOffset ===
                  state.selection.$from.parent.content.size
                  ? {
                      explicit: true,
                      from: state.selection.$from.start(),
                      query: state.selection.$from.parent.textContent,
                      to: state.selection.from,
                    }
                  : slashQuery(state);
              if (!query) return null;
              if (meta?.dismiss) return null;
              // Escape stays dismissed until the document/selection changes.
              if (
                !previous &&
                !tr.docChanged &&
                !tr.selectionSet &&
                !meta?.open
              )
                return null;
              const same =
                previous?.from === query.from && previous.query === query.query;
              const items =
                same && !meta?.refresh
                  ? previous.items
                  : matchingSlashItems(editor, query);
              const enabled = items.flatMap((item, index) =>
                item.disabled ? [] : [index],
              );
              const previousId = previous?.items[previous.index]?.id;
              const preserved = same
                ? items.findIndex(
                    (item) => item.id === previousId && !item.disabled,
                  )
                : -1;
              const start = enabled.indexOf(preserved);
              const next =
                (Math.max(0, start) + (meta?.direction ?? 0) + enabled.length) %
                enabled.length;
              return {
                ...query,
                index: enabled[next] ?? -1,
                items,
              };
            },
            init: () => null,
          },
        }),
      ];
    },
    name: "better-editor-suggestions",
    priority: 1100,
  });
}
