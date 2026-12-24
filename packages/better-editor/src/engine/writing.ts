import type { Node, Schema } from "@tiptap/pm/model";
import {
  type EditorState,
  NodeSelection,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { decodeBlocks, encodeBlocks } from "../serialization/tiptap";
import { type DocumentBlock, readBlock } from "../spec/reader";
import { editBlocks, selectedBlocks, setTextMark } from "./commands";
import { definitionOf, firstBlock } from "./compile";
import type { IdFactory } from "./identity";
import { restoreBlockSelection } from "./selection";
import { isToggle, nestSection, setCollapsed } from "./toggle";

function updateProps(previous: unknown, changes: Record<string, unknown>) {
  const props = {
    ...(previous && typeof previous === "object" ? previous : {}),
    ...changes,
  };
  for (const name of Object.keys(changes))
    if (changes[name] === undefined) delete props[name];
  return props;
}
function validate(schema: Schema, block: unknown): DocumentBlock {
  const definition = definitionOf(schema);
  return readBlock(definition, block);
}

const textProperties = new Set([
  "textColor",
  "backgroundColor",
  "textAlignment",
]);

/**
 * Changes a block's body. The wrapper, children, and authored targets survive.
 *
 * A block that becomes a toggle heading also takes in the section below it, so
 * that its arrow has something to hide.
 */
export function turnInto(
  transaction: Transaction,
  id: string,
  type: string,
  properties: Record<string, unknown> = {},
): Transaction | null {
  let target: { pos: number; node: Node } | undefined;
  transaction.doc.descendants((node, pos) => {
    if (node.type.name === "betterEditorBlock" && node.attrs.id === id) {
      target = { node, pos };
      return false;
    }
  });
  if (!target?.node.firstChild) return null;
  const { pos, node } = target;
  const body = node.firstChild;
  if (!body) return null;
  const [source] = decodeBlocks(transaction.doc.type.create(null, node));
  if (!source || (!body.isTextblock && body.type.name !== type)) return null;
  let hasInlineAtom = false;
  body.descendants((node) => {
    if (node.isInline && node.isAtom && !node.isText) hasInlineAtom = true;
  });
  const destination = transaction.doc.type.schema.nodes[type];
  if (!destination) return null;
  if (destination.spec.code && hasInlineAtom) return null;
  const props = Object.fromEntries(
    Object.entries(source.props ?? {}).filter(
      ([key]) =>
        textProperties.has(key) &&
        (type !== "quote" || key !== "textAlignment"),
    ),
  );
  const ordinary = destination.isTextblock && !destination.spec.code;
  const content = ordinary
    ? source.content
    : destination.spec.code
      ? body.textContent
      : type === "table"
        ? {
            rows: Array.from({ length: 3 }, () => ({
              cells: Array.from({ length: 3 }, () => ({
                content: "",
                type: "tableCell" as const,
              })),
            })),
            type: "tableContent",
          }
        : undefined;
  if (!ordinary && !destination.spec.code && body.content.size) return null;
  const candidate = validate(transaction.doc.type.schema, {
    id,
    type,
    ...(content !== undefined ? { content } : {}),
    props:
      type === source.type
        ? updateProps(source.props, properties)
        : ordinary
          ? updateProps(
              { ...props, ...(type === "heading" ? { level: 2 } : {}) },
              properties,
            )
          : updateProps({}, properties),
  });
  const replacement = encodeBlocks([candidate], transaction.doc.type.schema)
    .firstChild?.firstChild;
  if (!replacement) return null;
  const offset = transaction.selection.$from.parentOffset;
  transaction.replaceWith(pos + 1, pos + 1 + body.nodeSize, replacement);
  transaction.setSelection(
    replacement.isTextblock || replacement.type.name === "table"
      ? TextSelection.near(
          transaction.doc.resolve(
            pos +
              2 +
              (replacement.isTextblock
                ? Math.min(offset, replacement.content.size)
                : 0),
          ),
        )
      : NodeSelection.create(transaction.doc, pos),
  );
  if (isToggle(replacement) && !(isToggle(body) && body.type.name === type)) {
    setCollapsed(transaction, [id], false);
    if (type === "heading") nestSection(transaction, id);
  }
  return transaction;
}

/** Inspect selected bodies only; never allocate a transaction or decode a document. */
export function canChangeBlockType(
  state: EditorState,
  type: string,
  properties: Record<string, unknown> = {},
): boolean {
  const targets = selectedBlocks(state);
  if (!targets.length || !state.schema.nodes[type]) return false;
  return targets.every(({ node, id }) => {
    const body = node.firstChild;
    if (!body || (!body.isTextblock && body.type.name !== type)) return false;
    if (!state.schema.nodes[type]?.isTextblock && body.content.size)
      return false;
    if (state.schema.nodes[type]?.spec.code) {
      let hasInlineAtom = false;
      body.descendants((child) => {
        if (child.isInline && child.isAtom && !child.isText)
          hasInlineAtom = true;
      });
      if (hasInlineAtom) return false;
    }
    try {
      validate(state.schema, {
        id,
        props: {
          ...(body.type.name === type ? body.attrs.props : {}),
          ...properties,
        },
        type,
      });
      return true;
    } catch {
      return false;
    }
  });
}

export function changeBlockType(
  state: EditorState,
  type: string,
  properties?: Record<string, unknown>,
) {
  const targets = selectedBlocks(state);
  if (!targets.length) return null;
  const bookmark = state.selection.getBookmark();
  const tr = state.tr;
  // Work backwards so each body is replaced at its original position. Do not
  // dispatch a partial conversion when any selected block is incompatible.
  for (let index = targets.length - 1; index >= 0; index--) {
    const target = targets[index];
    if (
      !target ||
      !turnInto(
        tr,
        target.id,
        type,
        type === "numberedListItem" && index > 0
          ? { ...properties, restart: undefined, start: undefined }
          : properties,
      )
    )
      return null;
  }
  if (targets.length > 1 && !restoreBlockSelection(state, tr))
    tr.setSelection(bookmark.map(tr.mapping).resolve(tr.doc));
  return tr;
}

/** The block with these properties, or nothing if its type can't have them. */
function withProperties(
  state: EditorState,
  node: Node,
  properties: Record<string, unknown>,
): DocumentBlock | undefined {
  const [source] = decodeBlocks(state.doc.type.create(null, node));
  if (!source) return;
  try {
    return validate(state.schema, {
      ...source,
      props: updateProps(source.props, properties),
    });
  } catch {
    return;
  }
}

/** Whether every selected block can have these properties. */
export function canSetBlockProperties(
  state: EditorState,
  properties: Record<string, unknown>,
): boolean {
  const targets = selectedBlocks(state);
  return (
    targets.length > 0 &&
    targets.every(({ node }) => withProperties(state, node, properties))
  );
}

/**
 * Set properties on the selected blocks. `undefined` removes a property.
 *
 * A block that can't have them stays as it is, such as a divider between
 * paragraphs that get another alignment.
 */
export function setBlockProperties(
  state: EditorState,
  properties: Record<string, unknown>,
) {
  const { tr } = state;
  for (const { node, pos } of selectedBlocks(state)) {
    const body = node.firstChild;
    const updated = withProperties(state, node, properties);
    if (body && updated)
      tr.setNodeMarkup(pos + 1, undefined, {
        ...body.attrs,
        props: updated.props ?? null,
      });
  }
  return tr.docChanged ? tr : null;
}

/** Apply a color only to text; inline atoms have no domain text styles. */
export function setTextColor(
  state: EditorState,
  name: "textColor" | "backgroundColor",
  value: string,
) {
  return setTextMark(state, name, value === "default" ? null : { value });
}

/** Swap the selected blocks with the one above or below them. */
export function moveSelectedBlock(state: EditorState, direction: -1 | 1) {
  const targets = selectedBlocks(state);
  const first = targets[0];
  const last = targets.at(-1);
  if (!first || !last) return null;
  const { siblings, parentId } = first;
  const next = (direction === 1 ? last : first).index + direction;
  if (next < 0 || next >= siblings.childCount) return null;
  let afterId: string | null =
    direction === 1
      ? siblings.child(next).attrs.id
      : next > 0
        ? siblings.child(next - 1).attrs.id
        : null;
  const operations = targets.map(({ id }) => {
    const operation = { afterId, id, parentId, type: "move" as const };
    afterId = id;
    return operation;
  });
  if (targets.length === 1) return editBlocks(state.tr, operations, first.id);
  const tr = editBlocks(state.tr, operations);
  restoreBlockSelection(state, tr);
  return tr;
}

export function removeSelectedBlock(state: EditorState, createId: IdFactory) {
  const targets = selectedBlocks(state);
  const first = targets[0];
  if (!first) return null;
  const tr = editBlocks(
    state.tr,
    targets.map(({ id }) => ({ id, type: "remove" })),
  );
  if (!tr.doc.childCount)
    tr.insert(
      0,
      encodeBlocks(
        [firstBlock(definitionOf(state.schema), createId())],
        state.schema,
      ).content,
    );
  tr.setSelection(
    TextSelection.near(
      tr.doc.resolve(Math.min(first.pos + 2, tr.doc.content.size)),
    ),
  );
  return tr;
}
