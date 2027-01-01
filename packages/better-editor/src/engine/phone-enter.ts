import { Extension, isAndroid, isiOS } from "@tiptap/core";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { readCursor } from "./read-cursor";

/** Press Enter in the editor. Returns whether something answered. */
function pressEnter(view: EditorView, shiftKey = false) {
  const enter = new KeyboardEvent("keydown", { key: "Enter", shiftKey });
  return Boolean(view.someProp("handleKeyDown", (press) => press(view, enter)));
}

/**
 * Give Enter on a phone the same rules as on a computer.
 *
 * On iOS and Android, ProseMirror doesn't answer the key. It lets the browser
 * change the page, and guesses from the result that it was Enter. With our
 * nested blocks it guesses wrong on Android, and the rest of the line ends up
 * inside the new one. Outside of a text it even cancels the key. The newest
 * version was 1.46.0 when we checked, and nobody had reported it.
 *
 * So this answers earlier, in `beforeinput`, when the browser says what it is
 * about to do. Canceling the key itself would confuse the keyboard of iOS, for
 * example about capitals.
 */
export const phoneEnterExtension = Extension.create({
  addProseMirrorPlugins() {
    if (!isiOS() && !isAndroid()) return [];
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            beforeinput(view, event) {
              const isLineBreak = event.inputType === "insertLineBreak";
              if (!isLineBreak && event.inputType !== "insertParagraph")
                return false;
              if (!view.editable || view.composing || !event.cancelable)
                return false;
              readCursor(view);
              if (pressEnter(view, isLineBreak)) event.preventDefault();
              return true;
            },
            keydown(view, event) {
              if (event.key !== "Enter") return false;
              if (event.ctrlKey || event.altKey || event.metaKey) return false;
              // Without a cursor in text, the browser has nothing to change and
              // sends no `beforeinput`.
              if (view.state.selection instanceof TextSelection) return true;
              // An iPhone also reports an automatic capital as Shift.
              const isShift = event.shiftKey && !isiOS();
              if (pressEnter(view, isShift)) event.preventDefault();
              return true;
            },
            keypress: (_view, event) => event.key === "Enter",
          },
        },
      }),
    ];
  },
  name: "phoneEnter",
});
