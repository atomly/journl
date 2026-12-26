import { Extension } from "@tiptap/core";
import { Fragment, type Node } from "@tiptap/pm/model";
import {
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { selectedBlocks } from "./commands";
import { blockDefinition } from "./compile";
import { outlineLevel } from "./headings";
import { blockAt } from "./identity";

/** The IDs of collapsed blocks. View state: never stored, shared or undone. */
const collapsedKey = new PluginKey<ReadonlySet<string>>(
  "better-editor-collapsed",
);

/** Whether a block body has an arrow that hides the blocks inside it. */
export function isToggle(body: Node | null | undefined): boolean {
  if (!body) return false;
  return blockDefinition(body)?.collapsible?.(body.attrs.props ?? {}) ?? false;
}

export function isCollapsed(state: EditorState, id: string): boolean {
  return collapsedKey.getState(state)?.has(id) ?? false;
}

/** Collapse or expand blocks when `transaction` is applied. */
export function setCollapsed(
  transaction: Transaction,
  ids: readonly string[],
  collapsed: boolean,
): Transaction {
  const changes: ReadonlyMap<string, boolean> | undefined =
    transaction.getMeta(collapsedKey);
  return transaction.setMeta(
    collapsedKey,
    new Map([...(changes ?? []), ...ids.map((id) => [id, collapsed] as const)]),
  );
}

/**
 * Collapse or expand a toggle.
 *
 * When the toggle is one of several selected blocks, every selected toggle ends
 * up in the same state as this one. A cursor inside content that gets hidden
 * moves to the end of the toggle's own text.
 *
 * @returns `null` if the block is not a toggle.
 */
export function toggleCollapsed(
  state: EditorState,
  id: string,
): Transaction | null {
  const target = blockAt(state.doc, id);
  if (!isToggle(target.node.firstChild)) return null;
  const selected = state.selection.empty ? [] : selectedBlocks(state);
  const targets = selected.some((block) => block.id === id)
    ? selected.filter((block) => isToggle(block.node.firstChild))
    : [{ id, ...target }];
  const collapsed = !isCollapsed(state, id);
  const tr = setCollapsed(
    state.tr,
    targets.map((block) => block.id),
    collapsed,
  );
  if (!collapsed) return tr;
  const { head } = state.selection;
  const hiding = targets.find(({ pos, node }) => {
    const body = node.firstChild;
    return (
      body && head > pos + 1 + body.nodeSize && head < pos + node.nodeSize - 1
    );
  });
  // A selection of whole blocks stays, so the next click toggles them again.
  if (!hiding?.node.firstChild || targets.length > 1) return tr;
  return tr.setSelection(
    TextSelection.create(
      tr.doc,
      hiding.pos + 2 + hiding.node.firstChild.content.size,
    ),
  );
}

/**
 * Put the section below a heading inside it: every following sibling up to the
 * next heading of the same or a higher level. Blocks already inside stay first.
 */
export function nestSection(transaction: Transaction, id: string): Transaction {
  const { node, pos } = blockAt(transaction.doc, id);
  const level = (node.firstChild && outlineLevel(node.firstChild)) ?? 1;
  const $pos = transaction.doc.resolve(pos);
  const siblings = $pos.parent;
  const section: Node[] = [];
  for (let index = $pos.index() + 1; index < siblings.childCount; index++) {
    const sibling = siblings.child(index);
    const next = sibling.firstChild && outlineLevel(sibling.firstChild);
    if (next && next <= level) break;
    section.push(sibling);
  }
  if (!section.length) return transaction;
  const content = Fragment.fromArray(section);
  const end = pos + node.nodeSize;
  transaction.delete(end, end + content.size);
  insertChildren(transaction, id, content, "end");
  return transaction;
}

/** Add blocks at the start or end of a block's children. */
export function insertChildren(
  transaction: Transaction,
  id: string,
  content: Fragment,
  at: "start" | "end",
): Transaction {
  const { node, pos } = blockAt(transaction.doc, id);
  const body = node.firstChild;
  const group = transaction.doc.type.schema.nodes.betterEditorChildren;
  if (!body || !group) throw new Error(`Block cannot have children: ${id}`);
  const start = pos + 1 + body.nodeSize;
  if (node.childCount === 1)
    return transaction.insert(start, group.createChecked(null, content));
  return transaction.insert(
    at === "start" ? start + 1 : pos + node.nodeSize - 2,
    content,
  );
}

/** Keeps track of collapsed blocks, and opens one when the cursor lands in it. */
export const toggleExtension = Extension.create({
  addProseMirrorPlugins: () => [
    new Plugin<ReadonlySet<string>>({
      key: collapsedKey,
      state: {
        apply(transaction, previous, _, state) {
          const changes: ReadonlyMap<string, boolean> | undefined =
            transaction.getMeta(collapsedKey);
          if (!changes && !previous.size) return previous;
          const next = new Set(previous);
          for (const [id, collapsed] of changes ?? [])
            if (collapsed) next.add(id);
            else next.delete(id);
          if (next.size && (transaction.selectionSet || transaction.docChanged))
            expandAroundCursor(next, state);
          return next;
        },
        init: () => new Set(),
      },
    }),
  ],
  name: "better-editor-toggle",
});

/** Moving the cursor into hidden content, such as with Tab, must show it. */
function expandAroundCursor(collapsed: Set<string>, state: EditorState) {
  const { selection } = state;
  if (!(selection instanceof TextSelection)) return;
  const { $head } = selection;
  for (let depth = $head.depth; depth > 0; depth--)
    if ($head.node(depth).type.name === "betterEditorChildren")
      collapsed.delete($head.node(depth - 1).attrs.id);
}
