import { Extension, InputRule, markInputRule } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { indentBlock, selectedBlock, toggleTextMark } from "./commands";
import { defaultBody, defaultName } from "./compile";
import { blockAt, type IdFactory, splitBlock } from "./identity";
import { takeBackFormatting } from "./take-back-formatting";
import {
  insertChildren,
  isCollapsed,
  isToggle,
  toggleCollapsed,
} from "./toggle";
import { changeBlockType, moveSelectedBlock, turnInto } from "./writing";

const lists = new Set([
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
]);

/** Writing-specific keys run before generic split/join, without handling IME input. */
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
    addKeyboardShortcuts() {
      const run = (command: () => Transaction | null) => {
        if (this.editor.view.composing) return false;
        const tr = command();
        if (!tr) return false;
        this.editor.view.dispatch(tr.scrollIntoView());
        return true;
      };
      const type =
        (
          name: Parameters<typeof changeBlockType>[1],
          props?: Record<string, unknown>,
        ) =>
        () =>
          run(() => changeBlockType(this.editor.state, name, props));
      const tab = (backward: boolean) => {
        const { state, view } = this.editor;
        if (view.composing) return false;
        const parent = state.selection.$from.parent;
        if (parent.type.name === "codeBlock") {
          if (!backward) view.dispatch(state.tr.insertText("\t"));
          else {
            const offset = state.selection.$from.parentOffset;
            const line =
              parent.textContent.slice(0, offset).lastIndexOf("\n") + 1;
            const prefix = parent.textContent.slice(line, offset);
            const length = prefix.startsWith("\t")
              ? 1
              : prefix.startsWith("  ")
                ? 2
                : 0;
            if (length)
              view.dispatch(
                state.tr.delete(
                  state.selection.$from.start() + line,
                  state.selection.$from.start() + line + length,
                ),
              );
          }
          return true;
        }
        return false;
      };
      return {
        "Mod-Alt-0": type(defaultName(this.editor.schema)),
        "Mod-e": () => run(() => toggleTextMark(this.editor.state, "code")),
        "Mod-Shift-s": () =>
          run(() => toggleTextMark(this.editor.state, "strike")),
        ...Object.fromEntries(
          [1, 2, 3, 4, 5, 6].map((level) => [
            `Mod-Alt-${level}`,
            type("heading", { level }),
          ]),
        ),
        Backspace: () => {
          if (this.editor.view.composing || !this.editor.isEditable)
            return false;
          const { state } = this.editor;
          const target = selectedBlock(state);
          const body = target?.node.firstChild;
          if (
            target &&
            body &&
            lists.has(body.type.name) &&
            !body.content.size &&
            state.selection instanceof TextSelection &&
            state.selection.empty &&
            state.selection.$from.parent === body
          )
            return run(() => changeBlockType(state, defaultName(state.schema)));
          if (takeBackFormatting(this.editor)) return true;
          if (
            !target ||
            !body ||
            !state.selection.empty ||
            state.selection.$from.parentOffset
          )
            return false;
          if (body.type.name === "numberedListItem")
            return run(() => changeBlockType(state, defaultName(state.schema)));
          if (lists.has(body.type.name))
            return run(() =>
              target.parentId
                ? indentBlock(state, true)
                : changeBlockType(state, defaultName(state.schema)),
            );
          // The box goes first, also below text that could take in its own.
          if (body.type.name === "callout")
            return run(() => changeBlockType(state, defaultName(state.schema)));
          if (["heading", "quote"].includes(body.type.name)) {
            const previous = target.index
              ? target.siblings.child(target.index - 1)
              : null;
            const previousBody = previous?.firstChild;
            if (previous && previousBody?.isTextblock) {
              if (!previousBody.content.size && previous.childCount === 1)
                return run(() =>
                  state.tr.delete(target.pos - previous.nodeSize, target.pos),
                );
              // Let the generic join handle compatible text blocks.
              if (
                previousBody.type.validContent(
                  previousBody.content.append(body.content),
                )
              )
                return false;
            }
            return run(() => changeBlockType(state, defaultName(state.schema)));
          }
          return false;
        },
        Enter: () => {
          const { state, view } = this.editor;
          if (view.composing || !this.editor.isEditable) return false;
          const target = selectedBlock(state);
          const body = target?.node.firstChild;
          if (!target || !body) return false;
          if (
            !state.selection.empty ||
            !state.selection.$from.sameParent(state.selection.$to)
          )
            return false;
          const listItem = lists.has(body.type.name);
          const atEnd =
            state.selection.$from.parentOffset === body.content.size;
          const callout = body.type.name === "callout";
          const toggle = body.type.name === "heading" && isToggle(body);
          if ((callout || toggle) && atEnd) {
            // New writing belongs in the section, unless the section is hidden.
            // It belongs below a callout, and the blocks in there stay.
            const paragraph = state.schema.nodes.betterEditorBlock?.create(
              { id: createId() },
              defaultBody(state.schema),
            );
            if (!paragraph) return false;
            const tr = state.tr;
            const below = callout || isCollapsed(state, target.id);
            if (below) tr.insert(target.pos + target.node.nodeSize, paragraph);
            else
              insertChildren(tr, target.id, Fragment.from(paragraph), "start");
            tr.setSelection(
              TextSelection.create(
                tr.doc,
                below
                  ? target.pos + target.node.nodeSize + 2
                  : target.pos + 1 + body.nodeSize + 3,
              ),
            );
            view.dispatch(tr.scrollIntoView());
            return true;
          }
          // An empty last line leaves the section. Phones have no Shift+Tab.
          if (
            body.type.name === defaultName(state.schema) &&
            !body.content.size &&
            target.parentId &&
            target.index === target.siblings.childCount - 1 &&
            target.node.childCount === 1
          ) {
            const parent = blockAt(state.doc, target.parentId).node.firstChild;
            if (parent?.type.name === "heading" && isToggle(parent))
              return run(() => indentBlock(state, true));
          }
          if (listItem && !body.content.size)
            return run(() =>
              target.parentId &&
              target.index === target.siblings.childCount - 1 &&
              target.node.childCount === 1
                ? indentBlock(state, true)
                : changeBlockType(state, defaultName(state.schema)),
            );
          const heading = body.type.name === "heading";
          if (!listItem && !(heading && atEnd)) return false;
          const tr = splitBlock(
            state.tr,
            target.id,
            state.selection.$from.parentOffset,
            createId,
          );
          const right = selectedBlock(tr);
          if (right && heading)
            turnInto(tr, right.id, defaultName(state.schema));
          else if (
            right?.node.firstChild &&
            (body.type.name === "checkListItem" ||
              body.type.name === "numberedListItem")
          ) {
            const props = { ...right.node.firstChild.attrs.props };
            if (body.type.name === "checkListItem") props.checked = false;
            else {
              delete props.start;
              delete props.restart;
            }
            const current = blockAt(tr.doc, right.id);
            tr.setNodeMarkup(current.pos + 1, undefined, { props });
          }
          view.dispatch(tr.scrollIntoView());
          return true;
        },
        "Mod-Alt-q": type("quote"),
        "Mod-Enter": () =>
          run(() => {
            const target = selectedBlock(this.editor.state);
            return target && toggleCollapsed(this.editor.state, target.id);
          }),
        "Mod-Shift-6": type("toggleListItem"),
        "Mod-Shift-7": type("numberedListItem"),
        "Mod-Shift-8": type("bulletListItem"),
        "Mod-Shift-9": type("checkListItem"),
        "Mod-Shift-ArrowDown": () =>
          run(() => moveSelectedBlock(this.editor.state, 1)),
        "Mod-Shift-ArrowUp": () =>
          run(() => moveSelectedBlock(this.editor.state, -1)),
        "Shift-Tab": () => tab(true),
        Tab: () => tab(false),
      };
    },
    name: "better-editor-writing",
    priority: 1050,
  });
}
