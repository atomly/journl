import { TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/**
 * Take over the cursor of the browser before something uses the cursor of the
 * editor. The browser moves its own first, and reports that a moment later.
 *
 * This is only for a cursor in text. ProseMirror has its own rules for the
 * selection of whole nodes, and moves that one itself.
 */
export function readCursor(view: EditorView) {
  const { doc, selection, tr } = view.state;
  if (!(selection instanceof TextSelection) || !view.hasFocus()) return;
  const browser = view.dom.ownerDocument.getSelection();
  if (!browser) return;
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
