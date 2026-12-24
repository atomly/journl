import { and, eq, inArray, type SQLWrapper, sql } from "@acme/db";
import {
  BlockEdge,
  BlockNode,
  BlockSearchText,
  Document,
  DocumentEmbedding,
  DocumentReference,
  ExploreClusterMember,
  Folder,
  JournalEntry,
  JournalReservation,
  Page,
  TreeEdge,
  TreeNode,
} from "@acme/db/schema";
import { TRPCError } from "@trpc/server";
import { publishDocumentEvent } from "~/documents/publish-event";
import { lockExploreOwner, markExploreDirty } from "~/explore/refresh";
import {
  detachEdge,
  insertEdgeAtPosition,
  lockTreeOwner,
  placeOf,
  type TreeDestination,
} from "~/trpc/procedures/tree-helpers";
import type { TRPCContext } from "~/trpc/trpc";

/**
 * Change only where a row belongs. Without its own `updated_at`, every row
 * would count as edited just now, and search would list it as such.
 */
function rehome(table: { updated_at: SQLWrapper }, workspaceId: string) {
  return {
    updated_at: sql<string>`${table.updated_at}`,
    workspace_id: workspaceId,
  };
}

/** Give documents, and everything stored with them, a new home. */
async function moveDocuments(
  tx: TRPCContext["db"],
  source: string,
  destination: string,
  documents: string[],
) {
  // Snapshot memberships use a composite FK to the document's current home.
  await tx
    .delete(ExploreClusterMember)
    .where(
      and(
        eq(ExploreClusterMember.workspace_id, source),
        inArray(ExploreClusterMember.document_id, documents),
      ),
    );
  const moved = await tx
    .update(Document)
    .set(rehome(Document, destination))
    .where(
      and(eq(Document.workspace_id, source), inArray(Document.id, documents)),
    )
    .returning({ id: Document.id });
  if (moved.length !== documents.length)
    throw new TRPCError({ code: "CONFLICT" });
  for (const table of [
    BlockNode,
    BlockEdge,
    BlockSearchText,
    DocumentEmbedding,
  ]) {
    await tx
      .update(table)
      .set(rehome(table, destination))
      .where(
        and(
          eq(table.workspace_id, source),
          inArray(table.document_id, documents),
        ),
      );
  }
  await tx
    .update(DocumentReference)
    .set(rehome(DocumentReference, destination))
    .where(
      and(
        eq(DocumentReference.workspace_id, source),
        inArray(DocumentReference.source_document_id, documents),
      ),
    );
  for (const documentId of documents)
    await publishDocumentEvent(tx, { documentId, type: "moved" });
}

/**
 * Move a page, or a folder with everything in it, to another workspace. Both
 * workspaces must be authorized before entering this transaction.
 *
 * @param place - Where it goes there. The default is the top.
 * @returns The paths of everything that moved, starting with the item itself,
 * and the place it had before.
 */
export async function moveSubtree(
  tx: TRPCContext["db"],
  source: string,
  destination: string,
  nodeId: string,
  place: TreeDestination = { parent_node_id: null },
) {
  if (source === destination) throw new TRPCError({ code: "BAD_REQUEST" });
  const order = [source, destination].sort();
  for (const id of order) await lockTreeOwner(tx, id);
  for (const id of order) await lockExploreOwner(tx, id);
  // UNION also bounds recursion if legacy data contains a cycle.
  const nodes = await tx.execute<{
    id: string;
    edge: string;
    page: string | null;
    folder: string | null;
  }>(sql`
 with recursive subtree(id) as (
 select ${TreeEdge.node_id} from ${TreeEdge}
 where ${TreeEdge.node_id}=${nodeId} and ${TreeEdge.workspace_id}=${source}
 union
 select e.node_id from ${TreeEdge} e inner join subtree s on e.parent_node_id=s.id
 where e.workspace_id=${source}
 )
 select n.id, e.id as edge,n.page_id as page,n.folder_id as folder
 from subtree s join ${TreeNode} n on s.id=n.id join ${TreeEdge} e on e.node_id=n.id
 where e.workspace_id=${source} and n.workspace_id=${source}`);
  const root = nodes.find((n) => n.id === nodeId);
  if (!root) throw new TRPCError({ code: "NOT_FOUND" });
  const folders = nodes.flatMap((n) => (n.folder ? [n.folder] : []));
  const pages = nodes.flatMap((n) => (n.page ? [n.page] : []));
  const ids = nodes.map((n) => n.id);
  // It is about to belong to the destination too, so nothing else would notice.
  if (place.parent_node_id && ids.includes(place.parent_node_id))
    throw new TRPCError({ code: "BAD_REQUEST" });
  const previous = placeOf(
    await detachEdge({ db: tx, edgeId: root.edge, workspaceId: source }),
  );
  if (folders.length) {
    const moved = await tx
      .update(Folder)
      .set(rehome(Folder, destination))
      .where(and(eq(Folder.workspace_id, source), inArray(Folder.id, folders)))
      .returning({ id: Folder.id });
    if (moved.length !== folders.length)
      throw new TRPCError({ code: "CONFLICT" });
  }
  if (pages.length) {
    const rows = await tx
      .update(Page)
      .set(rehome(Page, destination))
      .where(and(eq(Page.workspace_id, source), inArray(Page.id, pages)))
      .returning({ id: Page.document_id });
    if (rows.length !== pages.length) throw new TRPCError({ code: "CONFLICT" });
    const documents = rows.map((p) => p.id);
    await moveDocuments(tx, source, destination, documents);
  }
  await tx
    .update(TreeNode)
    .set(rehome(TreeNode, destination))
    .where(and(eq(TreeNode.workspace_id, source), inArray(TreeNode.id, ids)));
  await tx
    .update(TreeEdge)
    .set(rehome(TreeEdge, destination))
    .where(
      and(eq(TreeEdge.workspace_id, source), inArray(TreeEdge.node_id, ids)),
    );
  await insertEdgeAtPosition({
    anchorEdgeId: place.anchor_edge_id,
    db: tx,
    edgeId: root.edge,
    nodeId,
    parentNodeId: place.parent_node_id,
    position: place.position,
    workspaceId: destination,
  });
  for (const id of order) await markExploreDirty(tx, id);
  const paths = [root, ...nodes.filter((n) => n !== root)].flatMap((n) =>
    n.page ? [`/pages/${n.page}`] : n.folder ? [`/folders/${n.folder}`] : [],
  );
  return { paths, previous };
}

/**
 * Move the entry of one date to the same date in another workspace.
 *
 * A day has one entry, and this never merges or replaces writing, so it refuses when the other workspace already has one. Both
 * workspaces must be authorized before entering this transaction.
 */
export async function moveJournalEntry(
  tx: TRPCContext["db"],
  source: string,
  destination: string,
  entry: { date: string; documentId: string },
) {
  if (source === destination) throw new TRPCError({ code: "BAD_REQUEST" });
  const order = [source, destination].sort();
  // The first writing on an empty date takes the same lock.
  for (const id of order) await lockExploreOwner(tx, id);
  const [taken] = await tx
    .select({ id: JournalEntry.id })
    .from(JournalEntry)
    .where(
      and(
        eq(JournalEntry.workspace_id, destination),
        eq(JournalEntry.date, entry.date),
      ),
    );
  if (taken)
    throw new TRPCError({
      code: "CONFLICT",
      message: "That workspace already has an entry for this day.",
    });
  const [moved] = await tx
    .update(JournalEntry)
    .set(rehome(JournalEntry, destination))
    .where(
      and(
        eq(JournalEntry.workspace_id, source),
        eq(JournalEntry.date, entry.date),
        eq(JournalEntry.document_id, entry.documentId),
      ),
    )
    .returning({ id: JournalEntry.id });
  if (!moved)
    throw new TRPCError({
      code: "CONFLICT",
      message: "This entry has changed. Reload it before moving it.",
    });
  // Opening an empty day reserves a blank document. Drop it, and tell the tabs
  // that show it to open the entry instead.
  const [blank] = await tx
    .delete(JournalReservation)
    .where(
      and(
        eq(JournalReservation.workspace_id, destination),
        eq(JournalReservation.date, entry.date),
      ),
    )
    .returning({ documentId: JournalReservation.document_id });
  if (blank) {
    await tx.delete(Document).where(eq(Document.id, blank.documentId));
    await publishDocumentEvent(tx, {
      documentId: blank.documentId,
      type: "moved",
    });
  }
  await moveDocuments(tx, source, destination, [entry.documentId]);
  for (const id of order) await markExploreDirty(tx, id);
}
