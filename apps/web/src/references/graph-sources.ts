import type { BlockNode, DocumentReference } from "@acme/db/schema";
import { blockText, type NoteNames, truncate } from "./note-text";

type GraphOccurrenceRow = Pick<
  typeof DocumentReference.$inferSelect,
  "id" | "presentation" | "source_block_id" | "source_document_id"
>;
type GraphSourceBlock = Pick<
  typeof BlockNode.$inferSelect,
  "data" | "document_id" | "workspace_id"
>;
type GraphSourceNote = { href: string };

export type GraphSourceExcerpt = {
  blockId: string;
  excerpt: string;
  href: string;
};

export function createGraphSourceExcerpt(
  occurrence: GraphOccurrenceRow,
  block: GraphSourceBlock | undefined,
  note: GraphSourceNote | undefined,
  workspaceId: string,
  names: NoteNames,
): GraphSourceExcerpt | undefined {
  if (
    !block ||
    !note ||
    block.workspace_id !== workspaceId ||
    block.document_id !== occurrence.source_document_id
  )
    return undefined;
  return {
    blockId: occurrence.source_block_id,
    excerpt: truncate(blockText(block.data, names), 160).text,
    href: `${note.href}#block=${occurrence.source_block_id}`,
  };
}

type GraphEdgeAccumulator = {
  occurrenceCount: number;
  occurrenceIds: string[];
  presentations: Set<string>;
  sources: GraphSourceExcerpt[];
  sourceBlocks: string[];
};

export function addGraphOccurrence(
  edge: GraphEdgeAccumulator,
  occurrence: GraphOccurrenceRow,
  excerpt?: GraphSourceExcerpt,
) {
  if (edge.occurrenceIds.includes(occurrence.id)) return;
  edge.occurrenceIds.push(occurrence.id);
  edge.occurrenceCount = edge.occurrenceIds.length;
  edge.presentations.add(occurrence.presentation);
  if (
    edge.sourceBlocks.length < 3 &&
    !edge.sourceBlocks.includes(occurrence.source_block_id)
  )
    edge.sourceBlocks.push(occurrence.source_block_id);
  if (
    excerpt &&
    edge.sources.length < 3 &&
    !edge.sources.some((item) => item.blockId === excerpt.blockId)
  )
    edge.sources.push(excerpt);
}
