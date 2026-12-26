import {
  applyOperations,
  duplicateBlock as duplicate,
} from "@acme/better-editor/spec/tree";
import { z } from "zod/v4";
import { journlDocument } from "./definition";
import {
  type DocumentBlock,
  type DocumentOperation,
  parseBlock,
  zDocumentOperation,
} from "./schema";

export { DocumentOperationError } from "@acme/better-editor/spec/tree";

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
