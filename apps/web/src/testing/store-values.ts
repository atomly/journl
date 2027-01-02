import { createEditorParser } from "@acme/better-editor";
import { eq, isNull } from "@acme/db";
import type { db as Database } from "@acme/db/client";
import {
  BlockEdge,
  BlockNode,
  Document,
  DocumentCollaboration,
} from "@acme/db/schema";
import { DocumentReadError, documentBlocks } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { emptyDocument } from "@acme/document/empty-document";

const { toValue } = createEditorParser({ definition: journlDocument });

/**
 * Give the notes of a test the value that an editor opens. Tests insert only
 * rows. A note whose rows can't be read stays without one.
 */
export async function storeValues(
  db: Pick<typeof Database, "insert" | "select">,
) {
  const notes = await db
    .select({ id: Document.id })
    .from(Document)
    .leftJoin(
      DocumentCollaboration,
      eq(DocumentCollaboration.document_id, Document.id),
    )
    .where(isNull(DocumentCollaboration.document_id));
  const [nodes, edges] = await Promise.all([
    db.select().from(BlockNode),
    db.select().from(BlockEdge),
  ]);
  const values = notes.flatMap(({ id }) => {
    const inNote = (row: { document_id: string }) => row.document_id === id;
    try {
      const blocks = documentBlocks(nodes.filter(inNote), edges.filter(inNote));
      const { state } = blocks ? toValue(blocks) : emptyDocument(id);
      return { document_id: id, state };
    } catch (error) {
      if (error instanceof DocumentReadError) return [];
      throw error;
    }
  });
  if (values.length) await db.insert(DocumentCollaboration).values(values);
}
