import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { blockId } from "./block-id";
import { blockDefinition } from "./compile";
import { blockAt } from "./identity";

export type DocumentHeading = { id: string; level: number; text: string };

/** The level of a block in the outline, or nothing if it is not a heading. */
export function outlineLevel(body: Node): number | undefined {
  return blockDefinition(body)?.outline?.(body.attrs.props ?? {});
}

/** Every heading in the document, also those inside other blocks. */
export function documentHeadings(doc: Node): DocumentHeading[] {
  const headings: DocumentHeading[] = [];
  doc.descendants((node) => {
    const body =
      node.type.name === "betterEditorBlock" ? node.firstChild : null;
    const level = body ? outlineLevel(body) : undefined;
    if (body && level !== undefined)
      headings.push({
        id: blockId(node),
        level,
        text: body.textBetween(
          0,
          body.content.size,
          undefined,
          (leaf) => leaf.attrs.props?.label ?? "",
        ),
      });
    return (
      node.type.name === "betterEditorBlock" ||
      node.type.name === "betterEditorChildren"
    );
  });
  return headings;
}

/**
 * Scroll to a block and put the cursor in it. With `toggleExtension`, that also
 * opens the toggles around it. The focus stays where it is, so that a phone
 * does not open its keyboard.
 */
export function goToBlock(editor: Editor, id: string) {
  if (editor.isDestroyed) return;
  const { state, view } = editor;
  const { pos } = blockAt(state.doc, id);
  view.dispatch(
    state.tr.setSelection(TextSelection.near(state.doc.resolve(pos + 1))),
  );
  const element = view.nodeDOM(blockAt(editor.state.doc, id).pos);
  if (element instanceof HTMLElement)
    element.scrollIntoView({ behavior: "smooth", block: "start" });
}
