import { type Selection, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/**
 * Take over the cursor of the browser before something uses the cursor of the
 * editor, such as a key or the writing of others.
 *
 * An arrow key, Home or End moves the cursor in the browser. ProseMirror hears
 * about it from `selectionchange`, and the browser may handle the next key
 * before it sends that. Enter would then split the text at the old place.
 *
 * This is only for a cursor in text. ProseMirror has its own rules for the
 * selection of whole nodes, and moves that one itself.
 */
export function readCursor(view: EditorView) {
  if (view.state.selection instanceof TextSelection) takeOver(view);
}

/** How long ProseMirror waits after the focus, before it writes its cursor. */
const WRITES_CURSOR_AFTER = 20;

/** The editor's selection when somebody last pressed a key or the mouse. */
const pressed = new WeakMap<EditorView, Selection>();

/** Note that somebody presses in the text, which can move the browser's cursor. */
export function notePress(view: EditorView) {
  pressed.set(view, view.state.selection);
}

/** Forget the last press when the note loses the focus. */
export function forgetPress(view: EditorView) {
  pressed.delete(view);
}

/**
 * Keep the place of a press around the time that the note gets the focus.
 *
 * Soon after the focus, ProseMirror writes its own cursor into the page, unless
 * it has heard of a newer one by then. A browser can be later than that, and
 * the click or the key would be lost. So this reads the newer one right before.
 *
 * Call it before ProseMirror handles the focus, so that its timer runs first.
 * Without a press, the editor's cursor is the right one: a browser puts its own
 * at the start of a note that gets the focus from the Tab key.
 */
export function keepPress(view: EditorView) {
  setTimeout(() => {
    const before = pressed.get(view);
    if (before && !view.isDestroyed && view.state.selection.eq(before))
      takeOver(view);
  }, WRITES_CURSOR_AFTER);
}

function takeOver(view: EditorView) {
  const { doc, selection, tr } = view.state;
  const browser = view.dom.ownerDocument.getSelection();
  if (!browser || !view.hasFocus()) return;
  const { anchorNode, anchorOffset, focusNode, focusOffset } = browser;
  if (!inText(view, anchorNode) || !inText(view, focusNode)) return;
  const anchor = view.posAtDOM(anchorNode, anchorOffset, 1);
  const head = view.posAtDOM(focusNode, focusOffset, 1);
  if (anchor === selection.anchor && head === selection.head) return;
  const [$anchor, $head] = [doc.resolve(anchor), doc.resolve(head)];
  if ($anchor.parent.inlineContent && $head.parent.inlineContent)
    view.dispatch(tr.setSelection(new TextSelection($anchor, $head)));
}

/** Whether people can write at this place, which excludes images and buttons. */
function inText(view: EditorView, node: Node | null): node is Node {
  if (!node || !view.dom.contains(node)) return false;
  const element = node instanceof Element ? node : node.parentElement;
  return element?.closest("[contenteditable]") === view.dom;
}
