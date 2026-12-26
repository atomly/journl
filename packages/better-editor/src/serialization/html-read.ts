import type { TagParseRule } from "@tiptap/pm/model";
import { parseAttrs } from "../engine/schema-attributes";
import { defaultBlock } from "../spec/compose";
import type { DocumentDefinition, NodeDefinition } from "../spec/types";

/** Elements that stand on their own line, and can't hold other blocks. */
export const lineElements = new Set(
  "P H1 H2 H3 H4 H5 H6 PRE TABLE HR".split(" "),
);
const marker = "data-better-editor-body";
const isBlock = (node: DocumentDefinition[number]): node is NodeDefinition =>
  node.kind === "block";

/** The block that this editor wrote the element for. */
function ownBlock(definition: DocumentDefinition, element: Element) {
  const name = element.getAttribute(marker);
  return definition.filter(isBlock).find((node) => node.name === name);
}

/**
 * The block that an element stands for. Each block says itself which HTML it
 * reads. A paragraph that none of them takes is a block of the default kind.
 */
export function blockForElement(
  definition: DocumentDefinition,
  element: Element,
): NodeDefinition | undefined {
  return (
    ownBlock(definition, element) ??
    definition
      .filter(isBlock)
      .find(({ html }) => html?.read && element.matches(html.read.matches)) ??
    (element.tagName === "P" ? defaultBlock(definition) : undefined)
  );
}

/** The properties that a block takes from another program's element. */
export const propsFromElement = (node: NodeDefinition, element: Element) =>
  node.html?.read?.props?.(element);

/**
 * How ProseMirror finds a block in HTML, whoever wrote that HTML. An element
 * such as `blockquote` can hold blocks, and ProseMirror would leave them beside
 * an empty one. `normalizePastedHTML` takes those apart first, and marks them.
 */
export function htmlRule(
  definition: DocumentDefinition,
  node: NodeDefinition,
): TagParseRule {
  const elements = [
    `[${marker}="${node.name}"]`,
    ...(node.html?.read ? [node.html.read.matches] : []),
    ...(node === defaultBlock(definition) ? ["p"] : []),
  ];
  return {
    getAttrs(element) {
      if (blockForElement(definition, element) !== node) return false;
      if (element.getAttribute(marker) === node.name)
        return parseAttrs(element);
      if (node.content !== "none" && !lineElements.has(element.tagName))
        return false;
      return { props: propsFromElement(node, element) ?? null };
    },
    // The spaces between the rows of a table aren't text.
    ...(node.content === "table" ? {} : { preserveWhitespace: "full" }),
    tag: elements.join(", "),
  };
}
