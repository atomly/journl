import type { Node } from "@tiptap/pm/model";

/**
 * Read the ID of a block's node.
 *
 * ProseMirror does not type attributes. The identity extension gives each block
 * an ID before the editor shows a change, so only a transaction that is still
 * being built can hold a block without one.
 */
export function blockId(node: Node): string {
  return node.attrs.id;
}
