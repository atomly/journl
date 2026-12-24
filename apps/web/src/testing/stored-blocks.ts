import type { db as Database } from "@acme/db/client";
import { documentBlocks } from "@acme/document";

/** The blocks of a document as the rows for search and links hold them. */
export async function storedBlocks(
  database: Pick<typeof Database, "query">,
  documentId: string,
) {
  const where = { document_id: documentId };
  const [nodes, edges] = await Promise.all([
    database.query.BlockNode.findMany({ where }),
    database.query.BlockEdge.findMany({ where }),
  ]);
  return documentBlocks(nodes, edges) ?? [];
}
