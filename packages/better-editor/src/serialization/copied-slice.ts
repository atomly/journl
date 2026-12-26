import { Fragment, type Node, Slice } from "@tiptap/pm/model";

/**
 * What a selection copies, without the blocks around it.
 *
 * ProseMirror gives the selection with every block that it is in. If it starts in
 * a nested block, the slice begins with the parent, but without the parent's own
 * text. Nothing of the parent was selected, so what is nested in it takes its
 * place.
 */
export function copiedSlice(slice: Slice): Slice {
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
