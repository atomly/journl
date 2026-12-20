import type { DocumentDefinition } from "./types";
import { validateProps } from "./validate";

const reservedNames = [
  "doc",
  "text",
  "betterEditorBlock",
  "betterEditorChildren",
  "betterEditorBody",
  "inline",
  "tableRow",
  "tableCell",
  "tableParagraph",
  "constructor",
  "prototype",
  "__proto__",
] as const;
const reserved = new Set<string>(reservedNames);

/** Exclude editor-owned literals. A dynamic string still needs a runtime check. */
export type DefinitionName<Name extends string> = Exclude<
  Name,
  (typeof reservedNames)[number]
>;

/**
 * Combine groups without widening literal names or losing their property types.
 * Check dynamic names and collisions across groups before mounting an editor.
 *
 * @example
 * const comments = compose(paragraph, mention);
 * const handbook = compose(...comments, callout);
 */
export function compose<const D extends DocumentDefinition>(
  ...definitions: D & {
    [I in keyof D]: D[I] & { name: DefinitionName<D[I]["name"]> };
  }
): Readonly<D> {
  const names = new Set<string>();
  for (const item of definitions) {
    if (
      !/^[A-Za-z][A-Za-z0-9_]*$/.test(item.name) ||
      reserved.has(item.name) ||
      names.has(item.name)
    )
      throw new TypeError(`Invalid or duplicate definition: ${item.name}`);
    if (
      (item.name === "link") !==
      (item.kind === "mark" && item.value === "link")
    )
      throw new TypeError("Invalid link mark");
    names.add(item.name);
  }
  return Object.freeze(definitions);
}

/** Find the one inline block that can accept a first keystroke with empty props. */
export function defaultBlock(definition: DocumentDefinition) {
  const defaults = definition.filter(
    (node) => node.kind === "block" && node.default,
  );
  const node = defaults[0];
  if (
    defaults.length !== 1 ||
    node?.kind !== "block" ||
    node.content !== "inline"
  )
    throw new TypeError("An editable document needs one default inline block");
  validateProps(node.props, {}, node.name);
  return node;
}
