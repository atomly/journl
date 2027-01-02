import { seedCollaborationState } from "../engine/collaboration";
import { firstBlock } from "../engine/compile";
import { documentSchemas } from "../spec/schemas";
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

/**
 * The saved copy of a document that nobody wrote in yet: one empty block.
 *
 * It is the same for every browser and server. So the first keystrokes in two
 * tabs land in one paragraph.
 */
export function createEmptyDocument(options: {
  definition: DocumentDefinition;
  documentId: string;
}) {
  const { definition, documentId } = options;
  const { block: zBlock } = documentSchemas(definition);
  const first = firstBlock(definition, firstBlockId(documentId));
  return createDocumentSnapshot({
    blocks: [zBlock.parse(first)],
    definition,
    documentId,
  });
}

/**
 * The ID of the empty block that a new document starts with.
 *
 * Block IDs are unique across all documents, so this one cannot reuse a
 * fixed ID. Each hex digit of the document ID is inverted, and the UUID
 * version and variant digits are restored. Different documents get different
 * IDs, and the result never equals the document ID.
 *
 * It has to stay the same forever. Otherwise two tabs of different versions each
 * start with their own block, and their text does not merge.
 */
export function firstBlockId(documentId: string) {
  const digits = documentId.replace(/[0-9a-f]/gi, (digit) =>
    (15 - Number.parseInt(digit, 16)).toString(16),
  );
  // Keep it a version 4 UUID with the RFC 4122 variant.
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      digits,
    )
  )
    return digits;
  const variant = (8 | (Number.parseInt(digits[19] ?? "0", 16) & 3)).toString(
    16,
  );
  return `${digits.slice(0, 14)}4${digits.slice(15, 19)}${variant}${digits.slice(20)}`;
}
