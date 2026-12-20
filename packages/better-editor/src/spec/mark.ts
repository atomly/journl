import type { DefinitionName } from "./compose";
import type { MarkDefinition } from "./types";

/** Define a formatting attribute that can apply to ranges of text. */
export function defineMark<
  const Name extends string,
  const Value extends MarkDefinition["value"],
>(name: DefinitionName<Name>, value: Value) {
  return Object.freeze({ kind: "mark" as const, name, value });
}
