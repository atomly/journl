import { seedCollaborationState } from "../engine/collaboration";
import type { BlockOf, DocumentDefinition } from "../spec/types";
import { type DocumentSnapshot, encodeBytes } from "./document-transport";

/**
 * The saved copy of a new document.
 *
 * The same blocks always give the same snapshot. A browser and a server can
 * each create it, and edits made on either one still merge.
 *
 * @param options.documentId - Its ID in your database.
 * @param options.blocks - Their IDs must be unique among all documents.
 */
export function createDocumentSnapshot<const D extends DocumentDefinition>({
  blocks,
  definition,
  documentId,
}: {
  definition: D;
  documentId: string;
  blocks: readonly BlockOf<NoInfer<D>>[];
}): DocumentSnapshot {
  return {
    documentId,
    revision: 0,
    state: encodeBytes(seedCollaborationState({ blocks, definition })),
  };
}
