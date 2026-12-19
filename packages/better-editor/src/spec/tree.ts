import { z } from "zod/v4";
import type { DocumentBlock, DocumentOperation } from "./reader";
import { readBlock } from "./reader";
import type { BlockOf, DocumentDefinition, OperationOf } from "./types";

/** Preorder traversal preserves sibling order without a storage representation. */
export function walkBlocks<B extends { id: string; children?: B[] }>(
  blocks: readonly B[],
  visit?: (block: B, parent: string | null, previous: string | null) => void,
) {
  const ids = new Set<string>();
  function walk(items: readonly B[], parent: string | null, depth: number) {
    if (depth > 128) throw new Error("Nesting exceeds document limit");
    let previous: string | null = null;
    for (const item of items) {
      if (!item.id || ids.has(item.id))
        throw new Error("Duplicate or missing block ID");
      ids.add(item.id);
      visit?.(item, parent, previous);
      walk(item.children ?? [], item.id, depth + 1);
      previous = item.id;
    }
  }
  walk(blocks, null, 0);
}
export class DocumentOperationError extends Error {
  constructor(
    readonly index: number,
    readonly operation: DocumentOperation["type"],
    cause: unknown,
  ) {
    super(
      `Operation ${index} (${operation}): ${cause instanceof Error ? cause.message : "Invalid operation"}`,
      { cause },
    );
    this.name = "DocumentOperationError";
  }
}

const id = z.string().min(1);
const position = { afterId: id.nullable(), parentId: id.nullable() };
function parseOperation(
  definition: DocumentDefinition,
  value: unknown,
): DocumentOperation {
  const op = z
    .discriminatedUnion("type", [
      z.strictObject({
        block: z.unknown(),
        type: z.literal("insert"),
        ...position,
      }),
      z.strictObject({ id, type: z.literal("move"), ...position }),
      z.strictObject({ id, type: z.literal("remove") }),
      z.strictObject({
        data: z.strictObject({
          content: z.unknown().optional(),
          props: z.unknown().optional(),
          type: z.string(),
        }),
        id,
        type: z.literal("update"),
      }),
    ])
    .parse(value);
  if (op.type === "insert")
    return { ...op, block: readBlock(definition, op.block) };
  if (op.type === "update") {
    const validated: DocumentBlock = readBlock(definition, {
      id: op.id,
      ...op.data,
    });
    const { id: _, children: __, ...data } = validated;
    return { ...op, data };
  }
  return op;
}
/** Immutable headless edits; all operations succeed together or leave input intact. */
export function applyOperations<const D extends DocumentDefinition>(
  definition: D,
  input: readonly BlockOf<NoInfer<D>>[],
  operations: readonly OperationOf<NoInfer<D>>[],
): BlockOf<D>[];
export function applyOperations(
  definition: DocumentDefinition,
  input: readonly unknown[],
  operations: readonly unknown[],
): unknown[] {
  return editTree(
    input,
    operations.map((value) => parseOperation(definition, value)),
    (value) => readBlock(definition, value),
  );
}
export function editTree(
  input: readonly unknown[],
  validated: readonly DocumentOperation[],
  parseBlock: (value: unknown) => DocumentBlock,
): DocumentBlock[] {
  const blocks = input.map(parseBlock);
  walkBlocks(blocks);
  function locate(
    id: string,
    items = blocks,
  ): { block: DocumentBlock; siblings: DocumentBlock[]; index: number } {
    for (const [index, block] of items.entries()) {
      if (block.id === id) return { block, index, siblings: items };
      if (block.children?.length) {
        const found = find(id, block.children);
        if (found) return found;
      }
    }
    throw new Error(`Block not found: ${id}`);
  }
  function find(
    id: string,
    items: DocumentBlock[],
  ): ReturnType<typeof locate> | undefined {
    for (const [index, block] of items.entries()) {
      if (block.id === id) return { block, index, siblings: items };
      const child = find(id, block.children ?? []);
      if (child) return child;
    }
    return undefined;
  }
  for (const [indexInBatch, operation] of validated.entries()) {
    try {
      if (operation.type === "remove") {
        const target = locate(operation.id);
        target.siblings.splice(target.index, 1);
        continue;
      }
      if (operation.type === "update") {
        const target = locate(operation.id);
        target.siblings[target.index] = parseBlock({
          ...operation.data,
          children: target.block.children,
          id: operation.id,
        });
        continue;
      }
      if (operation.type !== "move" && operation.type !== "insert")
        throw new Error("Unknown operation");
      let block: DocumentBlock;
      if (operation.type === "move") {
        const target = locate(operation.id);
        // Reject self/descendant moves before changing the tree.
        if (
          operation.parentId === target.block.id ||
          (operation.parentId &&
            find(operation.parentId, target.block.children ?? []))
        )
          throw new Error("Cannot move a block into itself");
        if (operation.afterId === operation.id)
          throw new Error("Cannot position a block after itself");
        block = target.block;
        target.siblings.splice(target.index, 1);
      } else {
        block = parseBlock(operation.block);
        walkBlocks([block]);
      }
      let siblings = blocks;
      if (operation.parentId !== null) {
        const parent = locate(operation.parentId).block;
        parent.children ??= [];
        siblings = parent.children;
      }
      const index =
        operation.afterId === null
          ? 0
          : siblings.findIndex((item) => item.id === operation.afterId) + 1;
      if (operation.afterId !== null && index === 0)
        throw new Error("Predecessor is not in the destination sibling group");
      siblings.splice(index, 0, block);
    } catch (error) {
      throw new DocumentOperationError(indexInBatch, operation.type, error);
    }
  }
  walkBlocks(blocks); // Reject duplicate identities, including nested insertions.
  return blocks;
}

/** Copies get fresh identities; authored reference targets retain their meaning. */
export function duplicateBlock(
  block: DocumentBlock,
  createId: () => string,
): DocumentBlock {
  return {
    ...structuredClone(block),
    children: block.children?.map((child) => duplicateBlock(child, createId)),
    id: createId(),
  };
}
