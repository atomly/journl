import { seedCollaborationState } from "../engine/collaboration";
import { defaultBlock } from "../spec/compose";
import { documentSchemas } from "../spec/schemas";
import type { BlockOf, DocumentDefinition } from "../spec/types";
import { type DocumentSnapshot, encodeBytes } from "./document-transport";
import { firstBlockId } from "./first-block-id";

/**
 * The saved copy of a new document.
 *
 * The same blocks always give the same snapshot. A browser and a server can
 * each create it, and edits made on either one still merge.
 *
 * @param options.documentId - Its ID in your database.
 * @param options.blocks - Their IDs must be unique among all documents. Without
 *   blocks, the document starts with one empty paragraph. The first keystrokes
 *   in two tabs then land in the same paragraph.
 */
export function createDocumentSnapshot<const D extends DocumentDefinition>({
  blocks,
  definition,
  documentId,
}: {
  definition: D;
  documentId: string;
  blocks?: readonly BlockOf<NoInfer<D>>[];
}): DocumentSnapshot {
  const state = blocks?.length
    ? seedCollaborationState({ blocks, definition })
    : seedCollaborationState({
        blocks: [firstBlock(definition, documentId)],
        definition,
      });
  return { documentId, revision: 0, state: encodeBytes(state) };
}

function firstBlock<D extends DocumentDefinition>(
  definition: D,
  documentId: string,
) {
  const { name, optionalProps } = defaultBlock(definition);
  return documentSchemas(definition).parseBlock({
    id: firstBlockId(documentId),
    type: name,
    ...(!optionalProps && { props: {} }),
  });
}
