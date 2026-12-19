import type { MarkDefinition } from "./types";
export function defineMark<
  const Name extends string,
  const Value extends MarkDefinition["value"],
>(name: Name, value: Value) {
  return Object.freeze({ kind: "mark" as const, name, value });
}
