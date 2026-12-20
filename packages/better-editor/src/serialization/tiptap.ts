import { Fragment, type Mark, type Node, type Schema } from "@tiptap/pm/model";
import { TableMap } from "@tiptap/pm/tables";
import { compileSchema, definitionOf } from "../engine/compile";
import { required } from "../engine/required";
import {
  type DocumentBlock,
  type InlineContent,
  readBlock,
  type TableContent,
} from "../spec/reader";
import { walkBlocks } from "../spec/tree";
import type { BlockOf, DocumentDefinition } from "../spec/types";

/** Failed loads retain independent input; never return a partially normalized doc. */
export class AdapterReadError extends Error {
  readonly original: unknown;
  constructor(original: unknown, cause: unknown) {
    super("Document cannot be opened by the Tiptap adapter", { cause });
    this.name = "AdapterReadError";
    this.original = structuredClone(original);
  }
}

function invalidCode(): never {
  throw new Error("Expected plain code");
}
function textMarks(styles: Record<string, unknown>, schema: Schema): Mark[] {
  return Object.entries(styles).flatMap(([key, value]) => {
    if (!value) return [];
    const type = schema.marks[key];
    if (!type) throw new Error(`Unsupported text style: ${key}`);
    return [type.create(typeof value === "string" ? { value } : undefined)];
  });
}
function inlineNodes(
  content: InlineContent | undefined,
  schema: Schema,
): Node[] {
  if (content === undefined) return [];
  if (typeof content === "string") return content ? [schema.text(content)] : [];
  return content.flatMap((item): Node[] => {
    if (typeof item === "string") return inlineNodes(item, schema);
    if ("text" in item)
      return item.text
        ? [schema.text(item.text, textMarks(item.styles, schema))]
        : [];
    if ("props" in item)
      return [required(schema.nodes[item.type]).create({ props: item.props })];
    const link = required(schema.marks.link).create({ href: item.href });
    return inlineNodes(item.content, schema).map((node) =>
      node.mark([...node.marks, link]),
    );
  });
}
function tableRows(content: TableContent | undefined, schema: Schema): Node[] {
  return (content?.rows ?? []).map((row) => {
    const inlineCells = row.cells.every(
      (cell) => typeof cell === "string" || Array.isArray(cell),
    );
    return required(schema.nodes.tableRow).createChecked(
      { legacy: inlineCells },
      row.cells.map((cell) => {
        const structured = typeof cell === "object" && !Array.isArray(cell);
        return required(schema.nodes.tableCell).createChecked(
          {
            colspan: structured ? (cell.props?.colspan ?? 1) : 1,
            colwidth: null,
            props: structured ? (cell.props ?? null) : null,
            rowspan: structured ? (cell.props?.rowspan ?? 1) : 1,
          },
          required(schema.nodes.tableParagraph).createChecked(
            null,
            inlineNodes(structured ? cell.content : cell, schema),
          ),
        );
      }),
    );
  });
}

export function toTiptapDocument<const D extends DocumentDefinition>(
  definition: D,
  blocks: readonly BlockOf<NoInfer<D>>[],
): Node;
export function toTiptapDocument(
  blocks: readonly DocumentBlock[],
  schema: Schema,
): Node;
export function toTiptapDocument(
  first: readonly unknown[],
  second: Schema | readonly unknown[],
): Node {
  if ("nodes" in second) return encodeBlocks(first, second);
  if (!isDefinition(first)) throw new TypeError("Expected definition");
  return encodeBlocks(second, compileSchema(first));
}
function isDefinition(value: readonly unknown[]): value is DocumentDefinition {
  return value.every(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      "kind" in item &&
      "name" in item,
  );
}
export function encodeBlocks(input: readonly unknown[], schema: Schema): Node {
  try {
    const definition = definitionOf(schema);
    const blocks: DocumentBlock[] = input.map((value) =>
      readBlock(definition, value),
    );
    walkBlocks(blocks);
    const convert = (block: DocumentBlock): Node => {
      let body: Node;
      const attrs = { props: block.props ?? null };
      const content = block.content;
      const kind = definition?.find((node) => node.name === block.type);
      if (block.type === "table") {
        if (typeof content === "string" || Array.isArray(content))
          throw new TypeError("Expected table content");
        body = required(schema.nodes.table).createChecked(
          {
            ...attrs,
            columnWidths:
              content?.columnWidths?.map((width) => width ?? null) ?? null,
            contentPresent: block.content !== undefined,
            headerCols: content?.headerCols ?? null,
            headerRows: content?.headerRows ?? null,
          },
          tableRows(content, schema),
        );
        const map = TableMap.get(body);
        const rows: Node[] = [];
        body.forEach((row, rowOffset) => {
          const cells: Node[] = [];
          row.forEach((cell, cellOffset) => {
            const left = map.findCell(rowOffset + 1 + cellOffset).left;
            const widths = Array.from(
              { length: cell.attrs.colspan },
              (_, i) => content?.columnWidths?.[left + i] ?? 0,
            );
            cells.push(
              cell.type.create(
                {
                  ...cell.attrs,
                  colwidth: widths.some(Boolean) ? widths : null,
                },
                cell.content,
              ),
            );
          });
          rows.push(row.copy(Fragment.fromArray(cells)));
        });
        body = body.copy(Fragment.fromArray(rows));
      } else if (
        block.type === "codeBlock" ||
        (kind?.kind === "block" && kind.content === "text")
      ) {
        if (typeof content === "object" && !Array.isArray(content))
          throw new TypeError("Expected plain text");
        const text =
          typeof content === "string"
            ? content
            : (content ?? [])
                .map((item) =>
                  typeof item === "string"
                    ? item
                    : "text" in item
                      ? item.text
                      : invalidCode(),
                )
                .join("");
        body = required(schema.nodes[block.type]).createChecked(
          attrs,
          text ? schema.text(text) : undefined,
        );
      } else {
        if (typeof content === "object" && !Array.isArray(content))
          throw new TypeError("Unexpected table content");
        const type = schema.nodes[block.type];
        if (!type) throw new Error(`Unsupported block: ${block.type}`);
        body = type.createChecked(attrs, inlineNodes(content, schema));
      }
      return required(schema.nodes.betterEditorBlock).createChecked(
        { id: block.id },
        [
          body,
          ...(!block.children?.length
            ? []
            : [
                required(schema.nodes.betterEditorChildren).createChecked(
                  null,
                  block.children.map(convert),
                ),
              ]),
        ],
      );
    };
    const result = schema.topNodeType.createChecked(null, blocks.map(convert));
    result.check();
    return result;
  } catch (cause) {
    throw new AdapterReadError(input, cause);
  }
}

function readInline(node: Node): Exclude<InlineContent, string> {
  const result: Exclude<InlineContent, string> = [];
  node.forEach((child) => {
    if (child.isInline && child.isAtom && !child.isText) {
      if (child.marks.length)
        throw new Error("Inline atoms cannot carry text marks");
      result.push({
        props: structuredClone(child.attrs.props),
        type: child.type.name,
      });
      return;
    }
    if (!child.isText)
      throw new Error(`Unsupported inline node: ${child.type.name}`);
    const styles: Record<string, boolean | string> = {};
    const link = child.marks.find((mark) => mark.type.name === "link");
    for (const mark of child.marks) {
      if (mark.type.name === "link") continue;
      styles[mark.type.name] = mark.attrs.value ?? true;
    }
    const text = { styles, text: child.text ?? "", type: "text" as const };
    if (link) {
      const previous = result.at(-1);
      if (
        typeof previous === "object" &&
        "href" in previous &&
        previous.href === link.attrs.href &&
        Array.isArray(previous.content)
      )
        previous.content.push(text);
      else
        result.push({ content: [text], href: link.attrs.href, type: "link" });
    } else result.push(text);
  });
  return result;
}

function readTiptapDocument(
  doc: Node,
  cache?: WeakMap<Node, DocumentBlock>,
  provisionalId?: () => string,
): DocumentBlock[] {
  try {
    const definition = definitionOf(doc.type.schema);
    doc.check();
    if (doc.type.name !== "doc") throw new Error("Expected document root");
    const convert = (wrapper: Node): DocumentBlock => {
      const cached = cache?.get(wrapper);
      if (cached) return cached;
      if (wrapper.type.name !== "betterEditorBlock")
        throw new Error("Expected BetterEditor block wrapper");
      const body = required(wrapper.firstChild);
      const type = body.type.name;
      const data: Record<string, unknown> = {
        id: provisionalId ? provisionalId() : wrapper.attrs.id,
        type,
      };
      if (body.attrs.props !== null)
        data.props = structuredClone(body.attrs.props);
      if (type === "table") {
        if (body.attrs.contentPresent || body.childCount) {
          const rows: TableContent["rows"] = [];
          body.forEach((row) => {
            const cells: Extract<
              TableContent["rows"][number]["cells"][number],
              { type: "tableCell" }
            >[] = [];
            const inlineCells: InlineContent[] = [];
            row.forEach((cell) => {
              // The editor library may concatenate paragraphs when merging cells.
              // BetterEditor cells own inline content, so retain paragraph boundaries as newlines.
              const content: Exclude<InlineContent, string> = [];
              cell.forEach((paragraph, _offset, index) => {
                if (index)
                  content.push({ styles: {}, text: "\n", type: "text" });
                content.push(...readInline(paragraph));
              });
              const props = { ...cell.attrs.props };
              for (const key of ["colspan", "rowspan"] as const)
                if (cell.attrs[key] !== (props[key] ?? 1))
                  props[key] = cell.attrs[key];
              cells.push({
                content,
                type: "tableCell",
                ...(cell.attrs.props === null && !Object.keys(props).length
                  ? {}
                  : { props: structuredClone(props) }),
              });
              inlineCells.push(content);
            });
            rows.push({
              cells:
                row.attrs.legacy && cells.every((cell) => !cell.props)
                  ? inlineCells
                  : cells,
            });
          });
          const widths: (number | null)[] = [];
          const map = TableMap.get(body);
          body.forEach((row, rowOffset) => {
            row.forEach((cell, cellOffset) => {
              const col = map.findCell(rowOffset + 1 + cellOffset).left;
              for (let i = 0; i < cell.attrs.colspan; i++) {
                if (cell.attrs.colwidth?.[i])
                  widths[col + i] = cell.attrs.colwidth[i];
              }
            });
            while (widths.length < map.width) widths.push(null);
          });
          const columnWidths = widths.map((width) => width ?? null);
          const authored = body.attrs.columnWidths;
          const widthsChanged =
            columnWidths.some(
              (width, i) => width !== (authored?.[i] ?? null),
            ) ||
            (authored && authored.length !== columnWidths.length);
          data.content = {
            rows,
            type: "tableContent",
            ...Object.fromEntries(
              ["columnWidths", "headerRows", "headerCols"]
                .filter((key) => body.attrs[key] !== null)
                .map((key) => [key, structuredClone(body.attrs[key])]),
            ),
            ...(widthsChanged ? { columnWidths } : {}),
          };
        }
      } else if (body.type.spec.code) data.content = body.textContent;
      else if (body.isTextblock) data.content = readInline(body);
      const children: DocumentBlock[] = [];
      if (wrapper.childCount === 2)
        wrapper.child(1).forEach((child) => {
          children.push(convert(child));
        });
      const parsed: DocumentBlock = readBlock(definition, data);
      if (wrapper.childCount === 2) parsed.children = children;
      if (cache) {
        const freeze = (value: unknown) => {
          if (!value || typeof value !== "object" || Object.isFrozen(value))
            return;
          for (const child of Object.values(value)) freeze(child);
          Object.freeze(value);
        };
        freeze(parsed);
        cache.set(wrapper, parsed);
      }
      return parsed;
    };
    const result: DocumentBlock[] = [];
    doc.forEach((node) => {
      result.push(convert(node));
    });
    // Payloads were validated as each node was converted. Check cross-block
    // invariants without parsing every unchanged payload a second time.
    walkBlocks(result);
    if (cache) Object.freeze(result);
    return result;
  } catch (cause) {
    throw new AdapterReadError(doc.toJSON(), cause);
  }
}

/**
 * Check content after ProseMirror fits an open slice. Splitting a paragraph
 * can temporarily duplicate its ID until the identity plugin runs. Assign
 * IDs only in this throwaway read, leaving the real document untouched.
 */
export function acceptsPastedContent(before: Node, after: Node): boolean {
  // Unchanged top-level blocks are immutable and have already been checked.
  const existing = new Set(before.content.content);
  const changed = after.content.content.filter((block) => !existing.has(block));
  const doc = after.copy(Fragment.fromArray(changed));
  let next = 0;
  try {
    readTiptapDocument(doc, undefined, () => String(++next));
    return true;
  } catch (error) {
    if (error instanceof AdapterReadError) return false;
    throw error;
  }
}

export function fromTiptapDocument<D extends DocumentDefinition>(
  definition: D,
  doc: Node,
): BlockOf<D>[];
export function fromTiptapDocument(doc: Node): DocumentBlock[];
export function fromTiptapDocument(
  first: Node | DocumentDefinition,
  second?: Node,
): unknown[] {
  if ("type" in first) return readTiptapDocument(first);
  if (!second || definitionOf(second.type.schema) !== first)
    throw new Error("Document definition mismatch");
  return readTiptapDocument(second);
}

/** Immutable snapshots reuse validated payloads for unchanged ProseMirror nodes. */
export function createDocumentReader(): (doc: Node) => readonly DocumentBlock[];
export function createDocumentReader<D extends DocumentDefinition>(
  definition: D,
): (doc: Node) => readonly BlockOf<D>[];
export function createDocumentReader(definition?: DocumentDefinition) {
  const cache = new WeakMap<Node, DocumentBlock>();
  return (doc: Node): readonly unknown[] => {
    if (definition && definitionOf(doc.type.schema) !== definition)
      throw new Error("Document definition mismatch");
    return readTiptapDocument(doc, cache);
  };
}
