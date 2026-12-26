import {
  type AnyExtension,
  Extension,
  type Extensions,
  getSchema,
  Mark,
  Node,
} from "@tiptap/core";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { htmlRule } from "../serialization/html-read";
import { compose, defaultBlock } from "../spec/compose";
import type {
  Definition,
  DocumentDefinition,
  MarkDefinition,
  NodeDefinition,
} from "../spec/types";
import { validateProps } from "../spec/validate";
import { documentExtensions, safeEditorUrl } from "./schema";
import {
  htmlAttrs,
  parseAttrs,
  propsAttribute,
  textStyle,
} from "./schema-attributes";
import { tableExtensions } from "./table-schema";

/** Keep the local definition on the root spec, outside document JSON and updates. */
export function definitionOf(schema: Schema): DocumentDefinition {
  if (!schema.topNodeType.spec.betterEditorDefinition)
    throw new Error("Missing document definition");
  return schema.topNodeType.spec.betterEditorDefinition;
}

/** The definition of the block that has this body. Its type carries it. */
export function blockDefinition(body: PMNode): NodeDefinition | undefined {
  return body.type.spec.betterEditorNode;
}

function customNode(node: NodeDefinition) {
  const { name, content } = node;
  const inline = node.kind === "inline";
  const marker = inline
    ? "data-better-editor-inline"
    : "data-better-editor-body";
  return Node.create({
    addAttributes: propsAttribute,
    atom: content === "none",
    code: content === "text",
    content:
      content === "inline"
        ? "inline*"
        : content === "text"
          ? "text*"
          : undefined,
    group: inline ? "inline" : "betterEditorBody",
    inline,
    marks: content === "text" ? "" : undefined,
    name,
    parseHTML: inline
      ? () => [
          {
            getAttrs: parseAttrs,
            preserveWhitespace: "full",
            tag: `[${marker}="${name}"]`,
          },
        ]
      : undefined,
    renderHTML: ({ node: instance }) => {
      const attrs = { [marker]: name, ...htmlAttrs(instance.attrs) };
      if (content === "text") return ["pre", attrs, 0];
      if (content === "inline")
        return ["div", { ...attrs, style: textStyle(instance.attrs.props) }, 0];
      const label = node.fallback?.(instance.attrs.props ?? {}) ?? {
        text: name,
      };
      const href = label.href && safeEditorUrl(label.href);
      return [
        inline ? "span" : "div",
        attrs,
        href
          ? ["a", { href, rel: "noopener noreferrer" }, label.text]
          : label.text,
      ];
    },
  });
}
function customMark(mark: MarkDefinition) {
  return Mark.create({
    addAttributes: () =>
      mark.value === "string"
        ? { value: { default: "", rendered: false } }
        : {},
    excludes: "",
    name: mark.name,
    parseHTML: () => [
      {
        getAttrs: parseAttrs,
        tag: `span[data-better-editor-style="${mark.name}"]`,
      },
    ],
    renderHTML: ({ mark: instance }) => [
      "span",
      { "data-better-editor-style": mark.name, ...htmlAttrs(instance.attrs) },
      0,
    ],
  });
}

/** Whether a built-in block or mark is what the definition says it is. */
function fits(extension: AnyExtension, chosen: Definition) {
  if (extension instanceof Mark) {
    if (chosen.kind !== "mark") return false;
    if (extension.name === "link") return chosen.value === "link";
    const value = extension.config.addAttributes ? "string" : "boolean";
    return chosen.value === value;
  }
  if (!(extension instanceof Node) || chosen.kind !== "block") return false;
  const { content } = extension.config;
  if (content === "inline*") return chosen.content === "inline";
  return chosen.content === (content === "text*" ? "text" : "none");
}

/**
 * Keep line breaks while typing. ProseMirror reads a typed line back from the
 * page, and turns its breaks into spaces unless the node says that they count.
 */
function keepLineBreaks(extension: AnyExtension) {
  const holdsText =
    extension instanceof Node &&
    ["inline*", "text*"].some(
      (content) => content === extension.config.content,
    );
  return holdsText ? extension.extend({ whitespace: "pre" }) : extension;
}

export function compileExtensions(definition: DocumentDefinition): Extensions {
  compose(...definition);
  defaultBlock(definition);
  const selected = new Map(definition.map((item) => [item.name, item]));
  const nodes = new Map(selected);
  const extensions = documentExtensions().filter((item) => {
    // Not a choice: the document, its text, and the wrapper around each block.
    if (item instanceof Node && item.config.group !== "betterEditorBody")
      return true;
    const chosen = selected.get(item.name);
    if (!chosen) return false;
    if (!fits(item, chosen))
      throw new TypeError(`Incompatible ${chosen.kind}: ${item.name}`);
    selected.delete(item.name);
    return true;
  });
  for (const item of selected.values()) {
    if (
      item.name === "table" &&
      (item.kind !== "block" || item.content !== "table")
    )
      throw new TypeError("The table name requires the table schema");
    if (item.kind === "mark") extensions.push(customMark(item));
    else if (item.content === "table") {
      if (item.name !== "table")
        throw new TypeError("Table content requires the table schema");
      extensions.push(...tableExtensions());
    } else extensions.push(customNode(item));
  }
  extensions.push(
    Extension.create({
      extendNodeSchema(extension) {
        if (extension.name === "doc")
          return { betterEditorDefinition: definition };
        const node = nodes.get(extension.name);
        return {
          betterEditorNode: node,
          // Here, so that a view that replaces the node reads the same HTML.
          ...(node?.kind === "block"
            ? { parseDOM: [htmlRule(definition, node)] }
            : {}),
        };
      },
      name: "betterEditorDefinition",
    }),
  );
  return extensions.map(keepLineBreaks);
}

export function compileSchema(definition: DocumentDefinition) {
  return getSchema(compileExtensions(definition));
}

export function defaultName(schema: Schema) {
  const definition = definitionOf(schema);
  return defaultBlock(definition).name;
}

export function firstBlock(definition: DocumentDefinition, id: string) {
  const first = defaultBlock(definition);
  return {
    id,
    type: first.name,
    ...(first.optionalProps ? {} : { props: validateProps(first.props, {}) }),
  };
}
export function defaultBody(schema: Schema) {
  const block = firstBlock(definitionOf(schema), "");
  return schema.nodes[block.type]?.create({ props: block.props ?? null });
}
