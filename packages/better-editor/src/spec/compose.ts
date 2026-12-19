import type { DocumentDefinition } from "./types";
import { validateProps } from "./validate";

const reserved = new Set([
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
]);
/** Groups can be spread into a larger definition without losing their literal names. */
export function compose<const D extends DocumentDefinition>(...definitions: D) {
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
