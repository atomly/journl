import { z } from "zod/v4";
import {
  type DocumentBlock,
  type DocumentOperation,
  MAX_BLOCK_DEPTH,
  readBlock,
} from "./reader";
import type { BlockOf, DocumentDefinition, OperationOf } from "./types";

/**
 * Visit each block before its children, in sibling order. The visitor receives
 * the parent ID and previous sibling ID, or null when there is none.
 * Omit the visitor to check identities and depth without building an index.
 *
 * @throws {Error} If a block ID is missing or repeated, or nesting is too deep.
 */
export function walkBlocks<B extends { id: string; children?: B[] }>(
  blocks: readonly B[],
  visit?: (block: B, parent: string | null, previous: string | null) => void,
) {
  const ids = new Set<string>();
  function walk(items: readonly B[], parent: string | null, depth: number) {
    if (depth >= MAX_BLOCK_DEPTH)
      throw new Error("Nesting exceeds document limit");
    let previous: string | null = null;
    for (const item of items) {
      if (!item.id) throw new Error("Missing block ID");
      if (ids.has(item.id)) throw new Error("Duplicate block ID");
      ids.add(item.id);
      visit?.(item, parent, previous);
      if (item.children?.length) walk(item.children, item.id, depth + 1);
      previous = item.id;
    }
  }
  walk(blocks, null, 0);
}

/** Identify the failed operation by its zero-based index in the batch. */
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
const operationSchema = z.discriminatedUnion("type", [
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
]);

/** Check the operation shape first, then validate its payload against the selected nodes. */
function parseOperation(
  definition: DocumentDefinition,
  value: unknown,
): DocumentOperation {
  const op = operationSchema.parse(value);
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

/**
 * Validate and apply an ordered batch without mounting an editor. The input
 * stays intact even when a later operation fails.
 *
 * @example Move a paragraph to the start of a section, keeping its children.
 * applyOperations(definition, blocks, [
 *   { type: "move", id: "p", parentId: "section", afterId: null },
 * ]);
 */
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

/**
 * Apply validated operations to a private copy in order. Each operation sees
 * the preceding edits, so a move can target a parent inserted in this batch.
 *
 * @param parseBlock Return a validated, independent copy of a subtree.
 * @throws {DocumentOperationError} If an operation cannot be applied.
 * @throws {Error} If the initial or final tree has invalid IDs or nesting.
 */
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

/** Copy a subtree with fresh IDs while retaining its authored content and targets. */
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
