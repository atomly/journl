import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import type { Selection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { blockDefinition, defaultBody } from "../engine/compile";

/** Several lines of code stay code. Their breaks and indentation have a meaning. */
function isLinesOfCode(line: Node) {
  return (
    blockDefinition(line)?.content === "text" && line.textContent.includes("\n")
  );
}

/**
 * The text of a selection that is only a part of one block, as a plain line. A
 * word from a heading is not a heading. A table cell is no kind of line, so its
 * text always counts as a part.
 */
function partOfLine({ $from, $to }: Selection): Slice | undefined {
  const { parent } = $from;
  if (!$from.sameParent($to) || !parent.isTextblock) return;
  const isWhole =
    $from.parentOffset === 0 && $to.parentOffset === parent.content.size;
  if (isWhole && blockDefinition(parent)) return;
  const content = parent.content.cut($from.parentOffset, $to.parentOffset);
  if (isLinesOfCode(parent.copy(content))) return;
  const line = defaultBody(parent.type.schema)?.copy(content);
  return line && new Slice(Fragment.from(line), 1, 1);
}

/**
 * What a selection copies, without the blocks around it.
 *
 * ProseMirror gives the selection with every block that it is in. If it starts in
 * a nested block, the slice begins with the parent, but without the parent's own
 * text. Nothing of the parent was selected, so what is nested in it takes its
 * place.
 */
export function copiedSlice(slice: Slice, { state }: EditorView): Slice {
  // A block that is dragged is closed, and need not be the selection.
  const part = slice.openStart > 0 && partOfLine(state.selection);
  if (part) return part;
  let { content, openEnd, openStart } = slice;
  let first = content.firstChild;
  while (first?.type.name === "betterEditorBlock") {
    const children = first.firstChild;
    if (children?.type.name !== "betterEditorChildren") break;
    const after: Node[] = content.content.slice(1);
    content = children.content.append(Fragment.from(after));
    // The parent and its list of children were both cut open. So they are at
    // the end, if the selection ends in them too.
    openStart -= 2;
    if (!after.length) openEnd -= 2;
    first = content.firstChild;
  }
  return content === slice.content
    ? slice
    : new Slice(content, openStart, openEnd);
}

/**
 * What a paste puts in the line where it lands. The text of one line takes the
 * kind of that line. Only a whole line that isn't ordinary text, such as a
 * heading, brings its own kind, and only to a line of ordinary text.
 */
export function pastedSlice(slice: Slice, { $from }: Selection): Slice {
  if (!$from.parent.isTextblock) return slice;
  let line = slice.content;
  let { openEnd, openStart } = slice;
  // A copy of one line can have its block around it, cut open at both ends.
  while (line.childCount === 1 && openStart-- > 0 && openEnd-- > 0) {
    const node = line.firstChild;
    if (node?.isTextblock) {
      if (isLinesOfCode(node)) return slice;
      const ordinary = defaultBody(node.type.schema);
      const isOrdinary = ordinary && node.sameMarkup(ordinary);
      return isOrdinary || $from.parent.type !== ordinary?.type
        ? new Slice(node.content, 0, 0)
        : slice;
    }
    line = node?.content ?? Fragment.empty;
  }
  return slice;
}
