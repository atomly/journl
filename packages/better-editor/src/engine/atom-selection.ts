import { NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/** Shared by both frontends; depends only on semantic node names and selections. */
export function atomSelectionPlugin(): Plugin {
  return new Plugin({
    appendTransaction(transactions, _previous, state) {
      if (!transactions.some((transaction) => transaction.selectionSet))
        return null;
      const { selection, doc } = state;
      if (
        !(selection instanceof TextSelection) ||
        selection.to - selection.from !== 1
      )
        return null;
      const selected = doc.nodeAt(selection.from);
      if (!selected?.isAtom || !selected.isInline || selected.isText)
        return null;
      return state.tr.setSelection(NodeSelection.create(doc, selection.from));
    },
    props: {
      decorations({ doc, selection }) {
        if (selection.empty) return DecorationSet.empty;
        const decorations: Decoration[] = [];
        doc.nodesBetween(selection.from, selection.to, (node, pos) => {
          if (
            node.isAtom &&
            !node.isText &&
            pos >= selection.from &&
            pos + node.nodeSize <= selection.to
          ) {
            decorations.push(
              Decoration.node(pos, pos + node.nodeSize, {
                "data-atom-selected": "true",
              }),
            );
          }
        });
        return DecorationSet.create(doc, decorations);
      },
      handleDOMEvents: {
        keydown(view, event) {
          // A handled DOM event does not cancel browser focus traversal.
          return (
            event.key === "Tab" &&
            event.target instanceof Element &&
            event.target !== view.dom &&
            Boolean(
              event.target.closest(
                "button, input, select, textarea, a[href], [role='button']",
              ),
            )
          );
        },
      },
    },
  });
}
