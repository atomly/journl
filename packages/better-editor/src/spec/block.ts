import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { DefinitionName } from "./compose";
import type { BlockList, HtmlFormat, MarkdownFormat } from "./formats";
import type {
  BlockKeys,
  BlockMenuEntry,
  BlockNow,
  ContentKind,
  Fallback,
} from "./types";
import { validateProps } from "./validate";

/**
 * Describe a block in one place: what it stores, what menus offer for it, how
 * it looks in Markdown and HTML, and what an empty one says. The server reads it
 * too, so it has no components.
 *
 * A block without a `menu` can be stored and shown, but no menu offers it. A
 * block without text needs a readable `fallback`.
 *
 * @example
 * ```ts
 * const callout = defineBlock("callout", {
 *   content: "inline",
 *   menu: [{ group: "Text", icon: info, keywords: ["note"], title: "Callout" }],
 *   placeholder: "Callout",
 *   props: z.strictObject({}),
 * });
 * ```
 */
export function defineBlock<
  const Name extends string,
  S extends StandardSchemaV1,
  const C extends ContentKind,
  const Optional extends boolean = false,
>(
  name: DefinitionName<Name>,
  options: {
    props: S;
    content: C;
    default?: boolean;
    optionalProps?: Optional;
    menu?: readonly BlockMenuEntry<StandardSchemaV1.InferOutput<S>>[];
    list?: BlockList<StandardSchemaV1.InferOutput<S>>;
    markdown?: MarkdownFormat<StandardSchemaV1.InferOutput<S>>;
    html?: HtmlFormat<StandardSchemaV1.InferOutput<S>>;
    placeholder?: string | ((props: StandardSchemaV1.InferOutput<S>) => string);
    /** Its level in the outline of a document, such as 2 for a "Heading 2". */
    outline?: (props: StandardSchemaV1.InferOutput<S>) => number | undefined;
    /** Whether it has an arrow that hides the blocks inside it. */
    collapsible?: (props: StandardSchemaV1.InferOutput<S>) => boolean;
    /** What Enter, Backspace and Mod+Enter do in it. */
    keys?:
      | BlockKeys<StandardSchemaV1.InferOutput<S>>
      | ((
          props: StandardSchemaV1.InferOutput<S>,
          now: BlockNow,
        ) => BlockKeys<StandardSchemaV1.InferOutput<S>>);
  } & (C extends "none"
    ? { fallback: (props: StandardSchemaV1.InferOutput<S>) => Fallback }
    : { fallback?: never }),
) {
  const { props, content, fallback, keys, placeholder } = options;
  return Object.freeze({
    collapsible: options.collapsible,
    content,
    default: options.default,
    fallback: fallback
      ? (input: unknown) => fallback(validateProps(props, input, name))
      : undefined,
    html: options.html,
    keys: keys
      ? (input: unknown, now: BlockNow) =>
          typeof keys === "function"
            ? keys(validateProps(props, input, name), now)
            : keys
      : undefined,
    kind: "block" as const,
    list: options.list,
    markdown: options.markdown,
    menu: options.menu,
    name,
    optionalProps: options.optionalProps,
    outline: options.outline,
    placeholder:
      typeof placeholder === "string" ? () => placeholder : placeholder,
    props,
  });
}
