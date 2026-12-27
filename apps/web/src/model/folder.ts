import { and, eq, inArray } from "@acme/db";
import type { DbTransaction } from "@acme/db/client";
import { Folder, Page, TreeEdge, TreeNode } from "@acme/db/schema";
import { TRPCError } from "@trpc/server";
import { queueFolderDeletionCleanup } from "~/workflows/folder-deletion-queue";
import type { Db } from "./db";
import {
  addToTree,
  detachNode,
  lockTree,
  type TreeDestination,
} from "./tree/order";
import { findPlace, folderItem, readSubtree } from "./tree/read";
import type { Author } from "./workspace";

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "Folder not found" });

/** The workspace's folders with their place in the tree, or only one of them. */
export async function readFolders(db: Db, workspaceId: string, id?: string) {
  const rows = await db
    .select({
      edge_id: TreeEdge.id,
      folder: Folder,
      node_id: TreeNode.id,
      parent_node_id: TreeEdge.parent_node_id,
    })
    .from(Folder)
    .leftJoin(TreeNode, eq(TreeNode.folder_id, Folder.id))
    .leftJoin(TreeEdge, eq(TreeEdge.node_id, TreeNode.id))
    .where(
      and(
        eq(Folder.workspace_id, workspaceId),
        id ? eq(Folder.id, id) : undefined,
      ),
    );
  return rows.map(({ folder, ...place }) => ({ ...folder, ...place }));
}

export async function createFolder(
  tx: DbTransaction,
  author: Author,
  name: string,
  destination: TreeDestination,
) {
  await lockTree(tx, author.workspaceId);
  const [folder] = await tx
    .insert(Folder)
    .values({
      name,
      user_id: author.userId,
      workspace_id: author.workspaceId,
    })
    .returning();
  if (!folder) throw new Error("The folder was not created.");
  return folderItem(
    folder,
    await addToTree(tx, author, { folder_id: folder.id }, destination),
  );
}

export async function renameFolder(
  db: Db,
  workspaceId: string,
  id: string,
  name: string,
) {
  const [folder] = await db
    .update(Folder)
    .set({ name })
    .where(and(eq(Folder.id, id), eq(Folder.workspace_id, workspaceId)))
    .returning();
  if (!folder) throw notFound();
  return folder;
}

/**
 * Delete a folder with everything in it.
 *
 * This takes all of it out of the tree at once, and queues the deletion of what
 * was inside, which can be a lot.
 *
 * @returns The cleanup job to start after the transaction, if there is any.
 */
export async function deleteFolder(
  tx: DbTransaction,
  workspaceId: string,
  id: string,
) {
  await lockTree(tx, workspaceId);
  const place = await findPlace(tx, workspaceId, { folder_id: id });
  if (!place) throw notFound();
  const inside = (await readSubtree(tx, workspaceId, place.node_id)).filter(
    ({ node_id }) => node_id !== place.node_id,
  );
  await detachNode(tx, workspaceId, place.node_id);
  const nodeIds = inside.map(({ node_id }) => node_id);
  if (nodeIds.length) {
    const edges = and(
      eq(TreeEdge.workspace_id, workspaceId),
      inArray(TreeEdge.node_id, nodeIds),
    );
    // The rows point at each other, so clear that before deleting them.
    await tx
      .update(TreeEdge)
      .set({ next_edge_id: null, parent_node_id: null, prev_edge_id: null })
      .where(edges);
    await tx.delete(TreeEdge).where(edges);
  }
  // Its row in the tree goes with it.
  await tx
    .delete(Folder)
    .where(and(eq(Folder.id, id), eq(Folder.workspace_id, workspaceId)));
  const pageIds = inside.flatMap(({ page_id }) => page_id ?? []);
  const documents = pageIds.length
    ? await tx
        .select({ id: Page.document_id })
        .from(Page)
        .where(
          and(eq(Page.workspace_id, workspaceId), inArray(Page.id, pageIds)),
        )
    : [];
  return queueFolderDeletionCleanup(
    tx,
    {
      documentIds: documents.map((document) => document.id),
      folderIds: inside.flatMap(({ folder_id }) => folder_id ?? []),
      subtreeNodeIds: nodeIds,
    },
    workspaceId,
  );
}
