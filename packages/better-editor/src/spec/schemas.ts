import type { StandardSchemaV1 } from "@standard-schema/spec";
import { z } from "zod/v4";
import { plainText, tableSchemas } from "./content";
import type {
  BlockOf,
  ContentKind,
  DocumentDefinition,
  InlineOf,
  NodeDefinition,
} from "./types";
import { validateProps } from "./validate";

const object = z.strictObject;
const nothing = z.undefined().optional();
const id = z.string().min(1);
const place = id.nullable();

type InlineContent<D extends DocumentDefinition> = z.ZodUnion<
  readonly [z.ZodString, z.ZodArray<z.ZodType<InlineOf<D>>>]
>;
type Table<D extends DocumentDefinition> = ReturnType<
  typeof tableSchemas<InlineContent<D>>
>;
type Content<D extends DocumentDefinition, C extends ContentKind> = {
  inline: z.ZodOptional<InlineContent<D>>;
  none: typeof nothing;
  table: z.ZodOptional<Table<D>["zTableContent"]>;
  text: z.ZodOptional<typeof plainText>;
}[C];
type Props<S extends StandardSchemaV1> = S extends z.ZodType
  ? S
  : z.ZodType<StandardSchemaV1.InferOutput<S>>;
/** One member for each block, so that `type` narrows the others. */
type Data<D extends DocumentDefinition, N> = N extends NodeDefinition & {
  kind: "block";
}
  ? z.ZodObject<
      {
        type: z.ZodLiteral<N["name"]>;
        props: true extends N["optionalProps"]
          ? z.ZodOptional<Props<N["props"]>>
          : Props<N["props"]>;
        content: Content<D, N["content"]>;
      },
      z.core.$strict
    >
  : never;

export type DocumentSchemas<D extends DocumentDefinition> = {
  /** A block with its ID and the blocks inside it. */
  block: z.ZodType<BlockOf<D>>;
  /** What a block holds, without its ID and the blocks inside it. */
  data: z.ZodDiscriminatedUnion<Data<D, D[number]>[], "type">;
  inlineContent: InlineContent<D>;
  operation: ReturnType<
    typeof operationSchema<z.ZodType<BlockOf<D>>, DocumentSchemas<D>["data"]>
  >;
  /** Like `block.parse`, but the error says what is wrong inside the block. */
  parseBlock: (value: unknown) => BlockOf<D>;
  table: Table<D>["zTableContent"];
  tableCell: Table<D>["zTableCell"];
};

/** Zod can describe its own schemas to a model. Others can only be checked. */
function propsSchema({ name, props }: NodeDefinition): z.ZodType {
  if (props instanceof z.ZodType) return props;
  return z.unknown().transform((value, context) => {
    try {
      return validateProps(props, value, name);
    } catch {
      context.addIssue({ code: "custom", message: `Invalid ${name}` });
      return z.NEVER;
    }
  });
}

function inlineSchema(definition: DocumentDefinition) {
  const styles: Record<string, z.ZodType> = {};
  for (const mark of definition)
    if (mark.kind === "mark" && mark.value !== "link")
      styles[mark.name] = (
        mark.value === "boolean" ? z.boolean() : z.string()
      ).optional();
  const text = object({
    styles: object(styles).default({}),
    text: z.string(),
    type: z.literal("text"),
  });
  const parts: z.ZodType[] = [];
  for (const item of definition)
    if (item.kind === "mark" && item.value === "link")
      parts.push(
        object({
          content: z.union([z.string(), z.array(text)]),
          href: z.string(),
          type: z.literal("link"),
        }),
      );
    else if (item.kind === "inline")
      parts.push(
        object({
          content: nothing,
          props: propsSchema(item),
          type: z.literal(item.name),
        }),
      );
  return z.union([z.string(), text, ...parts]);
}

function operationSchema<Block extends z.ZodType, Data extends z.ZodType>(
  block: Block,
  data: Data,
) {
  return z.discriminatedUnion("type", [
    object({
      afterId: place,
      block,
      parentId: place,
      type: z.literal("insert"),
    }),
    object({ data, id, type: z.literal("update") }),
    object({ id, type: z.literal("remove") }),
    object({
      afterId: place,
      id,
      parentId: place,
      type: z.literal("move"),
    }),
  ]);
}

/**
 * The Zod schemas of everything that a definition can store. A server checks
 * what it receives with them, and `z.toJSONSchema` describes them to a model.
 *
 * @example
 * ```ts
 * const { block, operation } = documentSchemas(compose(paragraph, bold));
 * const operations = z.array(operation).parse(request.operations);
 * ```
 */
export function documentSchemas<const D extends DocumentDefinition>(
  definition: D,
): DocumentSchemas<D>;
// TypeScript can't follow a loop over the definition. The names above say what
// comes out, and the tests check it.
export function documentSchemas(definition: DocumentDefinition): unknown {
  const inlineContent = z.union([
    z.string(),
    z.array(inlineSchema(definition)),
  ]);
  const { zTableCell, zTableContent } = tableSchemas(inlineContent);
  const contents = {
    inline: inlineContent.optional(),
    none: nothing,
    table: zTableContent.optional(),
    text: plainText.optional(),
  } satisfies Record<ContentKind, z.ZodType>;
  const [first, ...rest] = definition.flatMap((node) => {
    if (node.kind !== "block") return [];
    const props = propsSchema(node);
    return object({
      content: contents[node.content],
      props: node.optionalProps ? props.optional() : props,
      type: z.literal(node.name),
    });
  });
  if (!first) throw new TypeError("A document needs a block");
  const data = z.discriminatedUnion("type", [first, ...rest]);
  // Check the data on its own, so that its strict schema can refuse unknown
  // keys without refusing the ID and the blocks inside.
  const envelope = z.looseObject({
    children: z.array(z.unknown()).optional(),
    id,
  });
  type Block = z.output<typeof data> & { id: string; children?: Block[] };
  const parseBlock = (value: unknown): Block => {
    const { id, children, ...body } = envelope.parse(value);
    return {
      ...data.parse(body),
      id,
      ...(children ? { children: children.map(parseBlock) } : {}),
    };
  };
  const block = z.unknown().transform((value, context) => {
    try {
      return parseBlock(value);
    } catch {
      context.addIssue({ code: "custom", message: "Invalid block" });
      return z.NEVER;
    }
  });
  return {
    block,
    data,
    inlineContent,
    operation: operationSchema(block, data),
    parseBlock,
    table: zTableContent,
    tableCell: zTableCell,
  };
}
