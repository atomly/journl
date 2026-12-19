import { z } from "zod/v4";
import type { BlockOf, DocumentDefinition, NodeDefinition } from "./types";
import { validateProps } from "./validate";

/** Maximum number of blocks on a path, counting the root block as level one. */
export const MAX_BLOCK_DEPTH = 128;

const object = z.strictObject;
const text = object({
  styles: z.record(z.string(), z.union([z.boolean(), z.string()])).default({}),
  text: z.string(),
  type: z.literal("text"),
});
const link = object({
  content: z.union([z.string(), z.array(text)]),
  href: z.string(),
  type: z.literal("link"),
});
const atom = object({
  content: z.undefined().optional(),
  props: z.unknown(),
  type: z.string(),
});
const inline = z.union([
  z.string(),
  z.array(z.union([z.string(), text, link, atom])),
]);
const cell = object({
  content: inline.optional(),
  props: object({
    backgroundColor: z.string().optional(),
    colspan: z.number().int().positive().optional(),
    rowspan: z.number().int().positive().optional(),
    textAlignment: z.enum(["left", "center", "right", "justify"]).optional(),
    textColor: z.string().optional(),
  }).optional(),
  type: z.literal("tableCell"),
});
const table = object({
  columnWidths: z
    .array(
      z
        .number()
        .nonnegative()
        .nullish()
        .transform((value) => value ?? undefined),
    )
    .optional(),
  headerCols: z.number().int().nonnegative().optional(),
  headerRows: z.number().int().nonnegative().optional(),
  rows: z.array(object({ cells: z.union([z.array(inline), z.array(cell)]) })),
  type: z.literal("tableContent"),
});
const envelope = object({
  children: z.array(z.unknown()).optional(),
  content: z.unknown().optional(),
  id: z.string().min(1),
  props: z.unknown().optional(),
  type: z.string(),
});
export type InlineContent = z.output<typeof inline>;
export type TableContent = z.output<typeof table>;
export type BlockData = {
  type: string;
  props?: unknown;
  content?: InlineContent | TableContent;
};
export type DocumentBlock = BlockData & {
  id: string;
  children?: DocumentBlock[];
};
export type DocumentOperation =
  | {
      type: "insert";
      block: DocumentBlock;
      parentId: string | null;
      afterId: string | null;
    }
  | {
      type: "move";
      id: string;
      parentId: string | null;
      afterId: string | null;
    }
  | { type: "remove"; id: string }
  | { type: "update"; id: string; data: BlockData };

export function nodeDefinition(
  definition: DocumentDefinition,
  name: string,
  kind: "block" | "inline",
): NodeDefinition {
  const node = definition.find((item) => item.name === name);
  if (!node || node.kind !== kind)
    throw new TypeError(`Unsupported ${kind}: ${name}`);
  return node;
}
function checkInline(
  definition: DocumentDefinition,
  content: InlineContent,
  location: string,
) {
  if (typeof content === "string") return;
  function checkText(value: z.output<typeof text>) {
    for (const [name, style] of Object.entries(value.styles)) {
      const mark = definition.find((d) => d.name === name);
      if (mark?.kind !== "mark" || mark.value !== typeof style)
        throw new TypeError(`Unsupported style: ${name}`);
    }
  }
  content.forEach((part, index) => {
    if (typeof part === "string") return;
    if ("props" in part) {
      const node = nodeDefinition(definition, part.type, "inline");
      part.props = validateProps(
        node.props,
        part.props,
        `${location}[${index}].${part.type}`,
      );
    } else if (part.type === "link") {
      if (
        !definition.some(
          (item) => item.kind === "mark" && item.value === "link",
        )
      )
        throw new TypeError("Unsupported link");
      if (Array.isArray(part.content)) part.content.forEach(checkText);
    } else checkText(part);
  });
}

function readBody(
  definition: DocumentDefinition,
  node: NodeDefinition,
  content: unknown,
  location: string,
) {
  if (content === undefined) return;
  if (node.content === "none")
    throw new TypeError(`Unexpected content: ${location}`);
  if (node.content === "table") {
    const value = table.parse(content);
    for (const [r, row] of value.rows.entries())
      for (const [c, item] of row.cells.entries()) {
        const data =
          typeof item === "object" && !Array.isArray(item)
            ? item.content
            : item;
        if (data !== undefined)
          checkInline(definition, data, `${location}[${r}][${c}]`);
      }
    return value;
  }
  const value = inline.parse(content);
  if (node.content === "text") {
    if (
      Array.isArray(value) &&
      value.some(
        (item) =>
          typeof item !== "string" &&
          (!("styles" in item) || Object.keys(item.styles).length),
      )
    )
      throw new TypeError("Expected plain text");
  } else checkInline(definition, value, location);
  return value;
}

/** Read untrusted blocks with the selected validators before conversion to editor state. */
export function readBlock<const D extends DocumentDefinition>(
  definition: D,
  value: unknown,
): DocumentDefinition extends D ? DocumentBlock : BlockOf<D>;
export function readBlock(
  definition: DocumentDefinition,
  value: unknown,
): DocumentBlock {
  function read(input: unknown, depth: number): DocumentBlock {
    if (depth >= MAX_BLOCK_DEPTH)
      throw new Error("Nesting exceeds document limit");
    const { type, id, props, content, children } = envelope.parse(input);
    const node = nodeDefinition(definition, type, "block");
    const location = `${id}.${type}`;
    const result: DocumentBlock = { id, type };
    if (props !== undefined || !node.optionalProps)
      result.props = validateProps(node.props, props, location);
    if (content !== undefined)
      result.content = readBody(definition, node, content, location);
    if (children)
      result.children = children.map((child) => read(child, depth + 1));
    return result;
  }
  return read(value, 0);
}
