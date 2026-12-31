import { TextSelection } from "@tiptap/pm/state";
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

/**
 * Take over the place that somebody clicks in a note without the focus.
 *
 * ProseMirror writes its own cursor into the page soon after the focus, unless
 * it has heard of the new one by then. WebKit can be later, and the click would
 * be lost. So this reads the new one right before that.
 */
export function readClick(view: EditorView) {
  const { selection } = view.state;
  if (view.hasFocus()) return;
  setTimeout(() => {
    if (!view.isDestroyed && view.state.selection.eq(selection)) takeOver(view);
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
