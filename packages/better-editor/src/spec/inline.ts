import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { DefinitionName } from "./compose";
import type { Fallback } from "./types";
import { validateProps } from "./validate";

/** Define an indivisible inline node and its text or link fallback. */
export function defineInline<
  const Name extends string,
  S extends StandardSchemaV1,
>(
  name: DefinitionName<Name>,
  options: {
    props: S;
    content: "none";
    fallback: (props: StandardSchemaV1.InferOutput<S>) => Fallback;
  },
) {
  const { props, content, fallback } = options;
  return Object.freeze({
    content,
    fallback: (input: unknown) => fallback(validateProps(props, input, name)),
    kind: "inline" as const,
    name,
    props,
  });
}
