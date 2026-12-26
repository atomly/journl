import { Fragment, type Node, Slice } from "@tiptap/pm/model";

/**
 * What a selection copies, without the blocks around it.
 *
 * A selection can start in a nested block and end after its parent. Then the
 * slice begins with the parent, but without the parent's own text. Nothing of
 * the parent was selected, so what is nested in it takes its place.
 */
export function copiedSlice(slice: Slice): Slice {
  let { content, openStart } = slice;
  let first = content.firstChild;
  while (first?.type.name === "betterEditorBlock") {
    const children = first.firstChild;
    if (children?.type.name !== "betterEditorChildren") break;
    const after: Node[] = content.content.slice(1);
    content = children.content.append(Fragment.from(after));
    // The parent and its list of children were both cut open.
    openStart -= 2;
    first = content.firstChild;
  }
  return content === slice.content
    ? slice
    : new Slice(content, Math.max(0, openStart), slice.openEnd);
}
