import { Extension, InputRule, markInputRule } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { selectedBlock } from "./commands";
import { defaultBody } from "./compile";
import { blockAt, type IdFactory } from "./identity";
import { isToggle } from "./toggle";
import { type changeBlockType, turnInto } from "./writing";

/** What people type at the start of a line, or around words, to format them. */
export function writingExtension(createId: IdFactory) {
  return Extension.create({
    addInputRules() {
      const blockRule = (
        find: RegExp,
        type: Parameters<typeof changeBlockType>[1],
        props: (
          match: RegExpMatchArray,
        ) => Record<string, unknown> = () => ({}),
      ) =>
        new InputRule({
          find,
          handler: ({ state, range, match }) => {
            const target = selectedBlock(state);
            if (
              !state.schema.nodes[type] ||
              !target ||
              target.node.firstChild !== state.selection.$from.parent ||
              !state.selection.$from.parent.isTextblock ||
              state.selection.$from.parent.type.spec.code ||
              state.selection.$from.parent.content.size !==
                range.to - range.from
            )
              return null;
            const tr = state.tr;
            tr.delete(range.from, range.to);
            if (!turnInto(tr, target.id, type, props(match))) return null;
            if (type === "divider") {
              const wrapper = state.schema.nodes.betterEditorBlock;
              const paragraph = defaultBody(state.schema);
              if (!wrapper || !paragraph) return null;
              const block = blockAt(tr.doc, target.id);
              const pos = block.pos + block.node.nodeSize;
              tr.insert(
                pos,
                wrapper.createChecked({ id: createId() }, paragraph),
              );
              tr.setSelection(TextSelection.create(tr.doc, pos + 2));
            }
          },
        });
      const marks = [
        ["bold", /(?:^|\s)(\*\*([^*]+)\*\*)$/],
        ["italic", /(?:^|\s)(_([^_]+)_)$/],
        ["strike", /(?:^|\s)(~~([^~]+)~~)$/],
        ["code", /(?:^|\s)(`([^`]+)`)$/],
      ] as const;
      return [
        blockRule(/^(#{1,6})\s$/, "heading", (match) => ({
          level: match[1]?.length ?? 1,
        })),
        blockRule(/^(#{1,6})>\s$/, "heading", (match) => ({
          isToggleable: true,
          level: match[1]?.length ?? 1,
        })),
        // "> " in front of a heading's text makes it a toggle.
        new InputRule({
          find: /^>\s$/,
          handler: ({ state, range }) => {
            const target = selectedBlock(state);
            const body = target?.node.firstChild;
            if (!target || body?.type.name !== "heading" || isToggle(body))
              return null;
            const tr = state.tr.delete(range.from, range.to);
            if (!turnInto(tr, target.id, "heading", { isToggleable: true }))
              return null;
          },
        }),
        blockRule(/^[-*+]\s$/, "bulletListItem"),
        blockRule(/^(\d+)\.\s$/, "numberedListItem", (match) => ({
          start: Number(match[1]),
        })),
        blockRule(/^\[([ xX]?)\]\s$/, "checkListItem", (match) => ({
          checked: match[1]?.toLowerCase() === "x",
        })),
        blockRule(/^>\s$/, "quote"),
        blockRule(/^```([\w-]*)\s$/, "codeBlock", (match) => ({
          language: match[1] || "auto",
        })),
        blockRule(/^---$/, "divider"),
        ...marks.flatMap(([name, find]) => {
          const type = this.editor.schema.marks[name];
          return type ? [markInputRule({ find, type })] : [];
        }),
      ];
    },
    name: "better-editor-writing",
  });
}
