import { documentSchemas } from "@acme/better-editor/spec/schemas";
import type {
  BlockOf,
  DataOf,
  OperationOf,
  TableOf,
} from "@acme/better-editor/spec/types";
import { z } from "zod/v4";
import { journlDocument } from "./definition";

type Definition = typeof journlDocument;
export type BlockData = DataOf<Definition>;
export type DocumentBlock = BlockOf<Definition>;
export type DocumentOperation = OperationOf<Definition>;
export type TableContent = TableOf<Definition>;

/** Version of Journl's wire contract, not an editor or database schema version. */
export const DOCUMENT_VERSION = 1 as const;

export const {
  block: zDocumentBlock,
  data: zBlockData,
  inlineContent: zInlineContent,
  operation: zDocumentOperation,
  parseBlock,
  table: zTableContent,
  tableCell: zTableCell,
} = documentSchemas(journlDocument);

export const zDocument = z.strictObject({
  version: z.literal(DOCUMENT_VERSION),
  blocks: z.array(zDocumentBlock),
});
export type JournlDocument = z.infer<typeof zDocument>;
export type DocumentBlocks = [DocumentBlock, ...DocumentBlock[]] | undefined;
