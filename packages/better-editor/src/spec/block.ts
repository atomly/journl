import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { DefinitionName } from "./compose";
import type { BlockMenuEntry, ContentKind, Fallback } from "./types";
import { validateProps } from "./validate";

/**
 * Describe a block in one place: what it stores, what menus offer for it, and
 * what an empty one says. Everything is data, so the server can read it too.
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
    placeholder?: string | ((props: StandardSchemaV1.InferOutput<S>) => string);
    /** Its level in the outline of a document, such as 2 for a "Heading 2". */
    outline?: (props: StandardSchemaV1.InferOutput<S>) => number | undefined;
    /** Whether it has an arrow that hides the blocks inside it. */
    collapsible?: (props: StandardSchemaV1.InferOutput<S>) => boolean;
  } & (C extends "none"
    ? { fallback: (props: StandardSchemaV1.InferOutput<S>) => Fallback }
    : { fallback?: never }),
) {
  const { collapsible, content, fallback, outline, placeholder, props } =
    options;
  return Object.freeze({
    collapsible: collapsible
      ? (input: unknown) => collapsible(validateProps(props, input, name))
      : undefined,
    content,
    default: options.default,
    fallback: fallback
      ? (input: unknown) => fallback(validateProps(props, input, name))
      : undefined,
    kind: "block" as const,
    menu: options.menu,
    name,
    optionalProps: options.optionalProps,
    outline: outline
      ? (input: unknown) => outline(validateProps(props, input, name))
      : undefined,
    placeholder:
      typeof placeholder === "function"
        ? (input: unknown) => placeholder(validateProps(props, input, name))
        : placeholder === undefined
          ? undefined
          : () => placeholder,
    props,
  });
}
