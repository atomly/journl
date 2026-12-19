import {
  applyOperations,
  duplicateBlock as duplicate,
} from "@acme/better-editor/spec/tree";
import { z } from "zod/v4";
import { journlDocument } from "./definition";
import {
  type DocumentBlock,
  parseBlock,
  zBlockData,
  zDocumentBlock,
} from "./schema";

export { DocumentOperationError } from "@acme/better-editor/spec/tree";

export const zDocumentOperation = z.discriminatedUnion("type", [
  z.strictObject({
    afterId: z.string().min(1).nullable(),
    block: zDocumentBlock,
    parentId: z.string().min(1).nullable(),
    type: z.literal("insert"),
  }),
  z.strictObject({
    data: zBlockData,
    id: z.string().min(1),
    type: z.literal("update"),
  }),
  z.strictObject({ id: z.string().min(1), type: z.literal("remove") }),
  z.strictObject({
    afterId: z.string().min(1).nullable(),
    id: z.string().min(1),
    parentId: z.string().min(1).nullable(),
    type: z.literal("move"),
  }),
]);
export type DocumentOperation = z.infer<typeof zDocumentOperation>;

/** Immutable headless edits; all operations succeed together or leave input intact. */
export function applyDocumentOperations(
  input: readonly DocumentBlock[],
  operations: readonly DocumentOperation[],
): DocumentBlock[] {
  const validated = z.array(zDocumentOperation).parse(operations);
  return applyOperations(journlDocument, input, validated);
}

/** Copies get fresh identities; authored reference targets retain their meaning. */
export function duplicateBlock(
  block: DocumentBlock,
  createId: () => string,
): DocumentBlock {
  return parseBlock(duplicate(block, createId));
}
