import { type Editor, Extension, isiOS, isMacOS } from "@tiptap/core";
import { keydownHandler } from "@tiptap/pm/keymap";
import {
  type Command,
  type EditorState,
  Plugin,
  type Transaction,
} from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import {
  extendBlockSelection,
  hasBlockSelection,
  leaveBlockSelection,
} from "./block-selection";
import {
  duplicateSelectedBlock,
  selectedBlock,
  toggleTextMark,
} from "./commands";
import { defaultName } from "./compile";
import type { IdFactory } from "./identity";
import {
  type Answer,
  backspace,
  change,
  deleteForward,
  enter,
  escapeKey,
  indent,
  indentSelected,
  leavesWhenEmpty,
  lineBreak,
} from "./key-rules";
import { pressInSlashMenu } from "./suggestions";
import { takeBackFormatting } from "./take-back-formatting";
import { toggleCollapsed } from "./toggle";
import { changeBlockType, moveSelectedBlock } from "./writing";

type MenuKeys = (event: KeyboardEvent) => boolean;
const openMenus = new WeakMap<Editor, MenuKeys>();

/**
 * Let an open list, such as one for `@`, use a key before the editor does.
 *
 * @param onKeyDown - Answers whether the list used the key.
 * @returns Call it when the list closes.
 */
export function openMenu(editor: Editor, onKeyDown: MenuKeys) {
  openMenus.set(editor, onKeyDown);
  return () => {
    if (openMenus.get(editor) === onKeyDown) openMenus.delete(editor);
  };
}

/**
 * The one place that decides what a key does.
 *
 * It asks in a fixed order: an open list, a table cell, selected blocks, the
 * block itself, the blocks around it, and then the general rule. It always
 * answers for Enter, Backspace, Delete and Tab, so no other plugin does.
 */
export function keysExtension(createId: IdFactory) {
  return Extension.create({
    addProseMirrorPlugins() {
      const { editor } = this;
      const shortcuts = keydownHandler(bindings(editor, createId));
      return [
        new Plugin({
          props: {
            handleDOMEvents: {
              // An input method that doesn't name its key, or has none: the
              // keyboard of a phone, or a voice.
              compositionstart(view) {
                writeBehindBlocks(view, createId);
                return false;
              },
            },
            handleKeyDown(view, event) {
              // Phones compose nearly every word. ProseMirror reads their Enter
              // and Backspace from the page, and Tiptap's own rules answer.
              if (view.composing && !answersWhileComposing(view.state, event))
                return false;
              return (
                openMenus.get(editor)?.(event) ||
                pressInSlashMenu(editor, event, createId) ||
                shortcuts(view, event)
              );
            },
            // A stray letter never replaces whole blocks.
            handleTextInput: ({ state }) => hasBlockSelection(state),
          },
        }),
      ];
    },
    name: "better-editor-keys",
    // First, so that no other plugin gets a key before.
    priority: 3000,
  });
}

/**
 * An input method would write over the selected blocks, and nothing can stop
 * it. So it writes behind their text.
 *
 * The line has to be there before the input method starts. Chromium starts
 * again in a line that is new by then, and the first letter would stay.
 */
export function writeBehindBlocks(view: EditorView, createId: IdFactory) {
  if (!view.editable || !hasBlockSelection(view.state)) return;
  const end = enter(view.state, createId);
  if (typeof end !== "string") view.dispatch(end);
}

/** The keys that would erase text with Tiptap's rules. */
function answersWhileComposing(state: EditorState, event: KeyboardEvent) {
  const { empty, $from } = state.selection;
  const startsText = empty && $from.parent.isTextblock && !$from.parentOffset;
  return hasBlockSelection(state) || (startsText && event.key === "Backspace");
}

function bindings(
  editor: Editor,
  createId: IdFactory,
): Record<string, Command> {
  const say =
    (rule: (state: EditorState) => Answer | null): Command =>
    (state, dispatch) => {
      const answer = rule(state);
      if (answer === "browser") return false;
      if (answer && answer !== "nothing") dispatch?.(answer.scrollIntoView());
      return true;
    };
  /** A shortcut that can't do anything here is left to the browser. */
  const run =
    (rule: (state: EditorState) => Transaction | null): Command =>
    (state, dispatch) => {
      const tr = rule(state);
      if (tr) dispatch?.(tr);
      return Boolean(tr);
    };
  const mark = (name: string) => run((state) => toggleTextMark(state, name));
  const type = (
    name: Parameters<typeof changeBlockType>[1],
    props?: Record<string, unknown>,
  ) => say((state) => changeBlockType(state, name, props) ?? "browser");
  const erase: Command = (state, dispatch, view) =>
    (!leavesWhenEmpty(state) && takeBackFormatting(editor)) ||
    say(backspace)(state, dispatch, view);
  const eraseForward = say(deleteForward);
  const leave = (at: "start" | "end") =>
    say((state) => leaveBlockSelection(state, at) ?? "browser");
  const extend = (direction: -1 | 1) =>
    say((state) =>
      hasBlockSelection(state)
        ? (extendBlockSelection(state, direction) ?? "nothing")
        : "browser",
    );
  return {
    // First, because a shortcut below can use the same keys, such as Ctrl+D.
    ...((isMacOS() || isiOS()) && {
      "Alt-Backspace": erase,
      "Alt-Delete": eraseForward,
      "Alt-d": eraseForward,
      "Ctrl-Alt-Backspace": eraseForward,
      "Ctrl-d": eraseForward,
      "Ctrl-h": erase,
    }),
    ArrowDown: leave("end"),
    ArrowLeft: leave("start"),
    ArrowRight: leave("end"),
    ArrowUp: leave("start"),
    Backspace: erase,
    Delete: eraseForward,
    Enter: say((state) => enter(state, createId)),
    Escape: run((state) => {
      const answer = escapeKey(state);
      return typeof answer === "string" ? null : answer;
    }),
    "Mod-Alt-0": type(defaultName(editor.schema)),
    ...Object.fromEntries(
      [1, 2, 3, 4, 5, 6].map((level) => [
        `Mod-Alt-${level}`,
        type("heading", { level }),
      ]),
    ),
    "Mod-[": say((state) => indentSelected(state, true)),
    "Mod-]": say((state) => indentSelected(state, false)),
    "Mod-Alt-q": type("quote"),
    "Mod-Backspace": erase,
    "Mod-b": mark("bold"),
    "Mod-Delete": eraseForward,
    "Mod-d": say(
      (state) => duplicateSelectedBlock(state, createId) ?? "browser",
    ),
    "Mod-Enter": say((state) => {
      const target = selectedBlock(state);
      return (target && toggleCollapsed(state, target.id)) || change(state);
    }),
    "Mod-e": mark("code"),
    "Mod-i": mark("italic"),
    "Mod-Shift-6": type("toggleListItem"),
    "Mod-Shift-7": type("numberedListItem"),
    "Mod-Shift-8": type("bulletListItem"),
    "Mod-Shift-9": type("checkListItem"),
    "Mod-Shift-ArrowDown": say(
      (state) => moveSelectedBlock(state, 1) ?? "browser",
    ),
    "Mod-Shift-ArrowUp": say(
      (state) => moveSelectedBlock(state, -1) ?? "browser",
    ),
    "Mod-Shift-s": mark("strike"),
    "Mod-u": mark("underline"),
    "Shift-ArrowDown": extend(1),
    "Shift-ArrowUp": extend(-1),
    "Shift-Backspace": erase,
    "Shift-Enter": say(lineBreak),
    "Shift-Tab": say((state) => indent(state, true)),
    Tab: say((state) => indent(state, false)),
  };
}
