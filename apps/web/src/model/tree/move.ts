import { and, eq, inArray } from "@acme/db";
import type { DbTransaction } from "@acme/db/client";
import { Folder, Page, TreeEdge, TreeNode } from "@acme/db/schema";
import { TRPCError } from "@trpc/server";
import { lockExploreOwner, markExploreDirty } from "~/explore/refresh";
import { moveDocuments, rehome } from "../document";
import {
  detachNode,
  locateNode,
  lockTree,
  placeAmong,
  placeEdge,
  type TreeDestination,
  writeSiblings,
} from "./order";
import { readSubtree } from "./read";

/** Move a page, or a folder with everything in it, within its workspace. */
export async function moveNode(
  tx: DbTransaction,
  workspaceId: string,
  nodeId: string,
  destination: TreeDestination,
) {
  const {
    edge,
    others,
    place: previous,
  } = await locateNode(tx, workspaceId, nodeId);
  const { anchor_edge_id, parent_node_id } = destination;
  const moved = { edge_id: edge.id, node_id: nodeId, parent_node_id, previous };
  if (parent_node_id === edge.parent_node_id) {
    if (anchor_edge_id !== edge.id)
      await writeSiblings(
        tx,
        workspaceId,
        parent_node_id,
        placeAmong(others, edge, destination),
      );
    return moved;
  }
  const inside = await readSubtree(tx, workspaceId, nodeId);
  if (inside.some(({ node_id }) => node_id === parent_node_id))
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "A folder can't go inside itself.",
    });
  await placeEdge(tx, workspaceId, edge, destination);
  await writeSiblings(tx, workspaceId, edge.parent_node_id, others);
  return moved;
}

/**
 * Move a page, or a folder with everything in it, to another workspace. Check
 * first that the person may use both.
 *
 * @param place - Where it goes there. The default is the top.
 * @returns The paths of everything that moved, starting with the item itself,
 * and the place it had before.
 */
export async function moveToWorkspace(
  tx: DbTransaction,
  source: string,
  destination: string,
  nodeId: string,
  place: TreeDestination = { parent_node_id: null },
) {
  if (source === destination) throw new TRPCError({ code: "BAD_REQUEST" });
  // Always in the same order, so two moves can't wait for each other.
  const order = [source, destination].sort();
  for (const id of order) await lockTree(tx, id);
  for (const id of order) await lockExploreOwner(tx, id);
  const subtree = await readSubtree(tx, source, nodeId);
  const root = subtree.find((node) => node.node_id === nodeId);
  if (!root) throw new TRPCError({ code: "NOT_FOUND" });
  const folders = subtree.flatMap(({ folder_id }) => folder_id ?? []);
  const pages = subtree.flatMap(({ page_id }) => page_id ?? []);
  const nodes = subtree.map(({ node_id }) => node_id);
  // It is about to belong to the destination too, so nothing else would notice.
  if (place.parent_node_id && nodes.includes(place.parent_node_id))
    throw new TRPCError({ code: "BAD_REQUEST" });
  const { edge, place: previous } = await detachNode(tx, source, nodeId);
  if (folders.length)
    await tx
      .update(Folder)
      .set(rehome(Folder, destination))
      .where(and(eq(Folder.workspace_id, source), inArray(Folder.id, folders)));
  if (pages.length) {
    const moved = await tx
      .update(Page)
      .set(rehome(Page, destination))
      .where(and(eq(Page.workspace_id, source), inArray(Page.id, pages)))
      .returning({ documentId: Page.document_id });
    await moveDocuments(
      tx,
      source,
      destination,
      moved.map(({ documentId }) => documentId),
    );
  }
  await tx
    .update(TreeNode)
    .set(rehome(TreeNode, destination))
    .where(and(eq(TreeNode.workspace_id, source), inArray(TreeNode.id, nodes)));
  await tx
    .update(TreeEdge)
    .set(rehome(TreeEdge, destination))
    .where(
      and(eq(TreeEdge.workspace_id, source), inArray(TreeEdge.node_id, nodes)),
    );
  await placeEdge(tx, destination, edge, place);
  for (const id of order) await markExploreDirty(tx, id);
  const paths = [root, ...subtree.filter((node) => node !== root)].flatMap(
    ({ folder_id, page_id }) =>
      page_id
        ? [`/pages/${page_id}`]
        : folder_id
          ? [`/folders/${folder_id}`]
          : [],
  );
  return { paths, previous };
}
