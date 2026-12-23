import { diffDocumentSnapshots } from "../engine/changes";
import { createEditorId } from "../engine/id";
import {
  type BlockData,
  type DocumentBlock,
  type DocumentOperation,
  readBlock,
} from "../spec/reader";
import type { BlockOf, DocumentDefinition, OperationOf } from "../spec/types";

type RebaseOptions<Block> = {
  /** The saved blocks the edits were typed on. */
  base: readonly Block[];
  /** The same document with the edits. */
  local: readonly Block[];
  /** The document that should receive the edits instead. */
  target: readonly Block[];
  /** IDs for carried blocks. Block IDs must be unique across a store. */
  createId?: () => string;
};

function isBlank(block: DocumentBlock) {
  const { content } = block;
  return (
    !block.children?.length &&
    (content === undefined ||
      content === "" ||
      (Array.isArray(content) && content.length === 0))
  );
}

function parentsOf(blocks: readonly DocumentBlock[]) {
  const parents = new Map<string, string | null>();
  const walk = (items: readonly DocumentBlock[], parent: string | null) => {
    for (const block of items) {
      parents.set(block.id, parent);
      walk(block.children ?? [], block.id);
    }
  };
  walk(blocks, null);
  return parents;
}

/**
 * Carry edits typed on one document over to another.
 *
 * A session can show a document before the server confirms it, such as a
 * new date before its document is reserved. The server may answer with a
 * different document: another tab reserved the date first, or the date became
 * a page. The edits then belong in the document the server named.
 *
 * Block IDs that the target has are edited in place. Blocks the edits added
 * or changed, and the target lacks, are added with new IDs after the target's
 * last block, in order. An untouched empty target is filled instead. Removals
 * and moves of blocks the target lacks are dropped, because the target never
 * had them.
 *
 * @returns Operations to pass to the target's `edit`.
 */
export function rebaseOnto<const D extends DocumentDefinition>(
  options: { definition: D } & RebaseOptions<BlockOf<NoInfer<D>>>,
): OperationOf<D>[];
export function rebaseOnto(
  options: { definition: DocumentDefinition } & RebaseOptions<unknown>,
): unknown[] {
  const { definition, createId = createEditorId } = options;
  const read = (blocks: readonly unknown[]) =>
    blocks.map((block) => readBlock(definition, block));
  const base = read(options.base);
  const local = read(options.local);
  const target = read(options.target);
  const existing = new Set(parentsOf(target).keys());
  const localParents = parentsOf(local);
  /** Where each carried block went in the target. */
  const carried = new Map<string, string>();
  const operations: DocumentOperation[] = [];
  /** Carried top-level blocks follow the target's last block, in order. */
  let after = target.at(-1)?.id ?? null;
  const [only] = target;
  let blank = target.length === 1 && only && isBlank(only) ? only : undefined;

  const resolve = (id: string | null) =>
    id === null ? null : existing.has(id) ? id : carried.get(id);

  function carry(
    id: string,
    data: BlockData,
    parentId: string | null,
    afterId: string | null,
  ) {
    const parent = resolve(parentId) ?? null;
    if (parent === null && blank && blank.type === data.type) {
      carried.set(id, blank.id);
      operations.push({ data, id: blank.id, type: "update" });
      after = blank.id;
      blank = undefined;
      return;
    }
    const placed = createId();
    carried.set(id, placed);
    operations.push({
      afterId: resolve(afterId) ?? (parent === null ? after : null),
      block: { ...data, id: placed },
      parentId: parent,
      type: "insert",
    });
    if (parent === null) after = placed;
    blank = undefined;
  }

  for (const operation of diffDocumentSnapshots(base, local, definition)) {
    switch (operation.type) {
      case "insert": {
        const { id, children: _children, ...data } = operation.block;
        if (!existing.has(id))
          carry(id, data, operation.parentId, operation.afterId);
        break;
      }
      case "update": {
        const id = resolve(operation.id);
        if (id) operations.push({ ...operation, id });
        else
          carry(
            operation.id,
            operation.data,
            localParents.get(operation.id) ?? null,
            null,
          );
        break;
      }
      case "move": {
        const id = resolve(operation.id);
        const parentId = resolve(operation.parentId);
        if (id && parentId !== undefined)
          operations.push({
            afterId: resolve(operation.afterId) ?? null,
            id,
            parentId,
            type: "move",
          });
        break;
      }
      case "remove": {
        const id = resolve(operation.id);
        if (id) operations.push({ id, type: "remove" });
        break;
      }
    }
  }
  return operations;
}
