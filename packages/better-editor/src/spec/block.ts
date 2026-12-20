import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { DefinitionName } from "./compose";
import type { ContentKind, Fallback } from "./types";
import { validateProps } from "./validate";

/** Define a block body and its properties. Atomic bodies require a readable fallback. */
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
  } & (C extends "none"
    ? { fallback: (props: StandardSchemaV1.InferOutput<S>) => Fallback }
    : { fallback?: never }),
) {
  const { props, content, fallback } = options;
  return Object.freeze({
    content,
    default: options.default,
    fallback: fallback
      ? (input: unknown) => fallback(validateProps(props, input, name))
      : undefined,
    kind: "block" as const,
    name,
    optionalProps: options.optionalProps,
    props,
  });
}
