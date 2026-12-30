import type { Node } from "@tiptap/pm/model";
import { blockId } from "./block-id";
import { blockDefinition } from "./compile";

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
