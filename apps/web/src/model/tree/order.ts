import { and, eq, inArray, isNull } from "@acme/db";
import { TreeEdge, TreeNode, Workspace } from "@acme/db/schema";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import type { Db } from "../db";
import type { Author } from "../workspace";

/** Where to put an item: at an end of a folder, or next to an item in it. */
export const zTreeDestination = z.object({
  anchor_edge_id: z.uuid().optional(),
  parent_node_id: z.uuid().nullable(),
  /** The default is "before": the top, or above the anchor. */
  position: z.enum(["before", "after"]).optional(),
});
export type TreeDestination = z.infer<typeof zTreeDestination>;

/** An item's place in the tree. Each edge points to the ones around it. */
type Edge = Pick<
  typeof TreeEdge.$inferSelect,
  "id" | "next_edge_id" | "node_id" | "parent_node_id" | "prev_edge_id"
>;

/**
 * Hold back other changes to the tree until the transaction ends. Take this
 * lock before the ones for Explore and documents.
 */
export async function lockTree(db: Db, workspaceId: string) {
  await db
    .select({ id: Workspace.id })
    .from(Workspace)
    .where(eq(Workspace.id, workspaceId))
    .for("no key update");
}

/** Everything directly inside a folder, or at the top, in its order. */
export async function readSiblings(
  db: Db,
  workspaceId: string,
  parentNodeId: string | null,
): Promise<Edge[]> {
  const edges = await db
    .select({
      id: TreeEdge.id,
      next_edge_id: TreeEdge.next_edge_id,
      node_id: TreeEdge.node_id,
      parent_node_id: TreeEdge.parent_node_id,
      prev_edge_id: TreeEdge.prev_edge_id,
    })
    .from(TreeEdge)
    .where(
      and(
        eq(TreeEdge.workspace_id, workspaceId),
        parentNodeId === null
          ? isNull(TreeEdge.parent_node_id)
          : eq(TreeEdge.parent_node_id, parentNodeId),
      ),
    )
    .orderBy(TreeEdge.created_at, TreeEdge.id);
  const byId = new Map(edges.map((edge) => [edge.id, edge]));
  const ordered = new Set<Edge>();
  // Deleting a row directly in the database leaves a gap in the chain. Follow
  // each part of it, so nothing is left out.
  for (const start of [
    ...edges.filter((edge) => edge.prev_edge_id === null),
    ...edges,
  ]) {
    let edge: Edge | undefined = start;
    while (edge && !ordered.has(edge)) {
      ordered.add(edge);
      edge = edge.next_edge_id ? byId.get(edge.next_edge_id) : undefined;
    }
  }
  return [...ordered];
}

/** Save what is directly inside a folder, or at the top, in its new order. */
export async function writeSiblings(
  db: Db,
  workspaceId: string,
  parentNodeId: string | null,
  siblings: Edge[],
) {
  const changes = siblings.flatMap((edge, index) => {
    const place = {
      next_edge_id: siblings[index + 1]?.id ?? null,
      parent_node_id: parentNodeId,
      prev_edge_id: siblings[index - 1]?.id ?? null,
    };
    return edge.next_edge_id === place.next_edge_id &&
      edge.parent_node_id === place.parent_node_id &&
      edge.prev_edge_id === place.prev_edge_id
      ? []
      : [{ id: edge.id, place }];
  });
  if (!changes.length) return;
  // Two edges can't point to the same one, not even between these updates.
  await db
    .update(TreeEdge)
    .set({ next_edge_id: null, prev_edge_id: null })
    .where(
      and(
        eq(TreeEdge.workspace_id, workspaceId),
        inArray(
          TreeEdge.id,
          changes.map(({ id }) => id),
        ),
      ),
    );
  for (const { id, place } of changes)
    await db
      .update(TreeEdge)
      .set(place)
      .where(and(eq(TreeEdge.id, id), eq(TreeEdge.workspace_id, workspaceId)));
}

/** The siblings with an edge added at its destination. */
export function placeAmong(
  siblings: Edge[],
  edge: Edge,
  { anchor_edge_id, position = "before" }: TreeDestination,
) {
  if (!anchor_edge_id)
    return position === "after" ? [...siblings, edge] : [edge, ...siblings];
  const anchor = siblings.findIndex(({ id }) => id === anchor_edge_id);
  if (anchor < 0)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "The item to place this next to is not there anymore.",
    });
  const index = position === "after" ? anchor + 1 : anchor;
  return [...siblings.slice(0, index), edge, ...siblings.slice(index)];
}

async function requireFolder(
  db: Db,
  workspaceId: string,
  nodeId: string | null,
) {
  if (!nodeId) return;
  const parent = await db.query.TreeNode.findFirst({
    columns: { node_type: true },
    where: { id: nodeId, workspace_id: workspaceId },
  });
  if (parent?.node_type !== "folder")
    throw new TRPCError({
      code: parent ? "BAD_REQUEST" : "NOT_FOUND",
      message: parent
        ? "Only a folder can hold other items."
        : "Destination folder not found",
    });
}

/** Put an edge at its destination. This leaves the ones it had around it. */
export async function placeEdge(
  db: Db,
  workspaceId: string,
  edge: Edge,
  destination: TreeDestination,
) {
  const { parent_node_id } = destination;
  await requireFolder(db, workspaceId, parent_node_id);
  const siblings = await readSiblings(db, workspaceId, parent_node_id);
  await writeSiblings(
    db,
    workspaceId,
    parent_node_id,
    placeAmong(
      siblings.filter(({ id }) => id !== edge.id),
      edge,
      destination,
    ),
  );
}

/** Give a new node its place. */
export async function insertEdge(
  db: Db,
  author: Author,
  nodeId: string,
  destination: TreeDestination,
) {
  await lockTree(db, author.workspaceId);
  const [edge] = await db
    .insert(TreeEdge)
    .values({
      node_id: nodeId,
      user_id: author.userId,
      workspace_id: author.workspaceId,
    })
    .returning();
  if (!edge) throw new Error("The item was not added to the tree.");
  await placeEdge(db, author.workspaceId, edge, destination);
  return {
    edge_id: edge.id,
    node_id: nodeId,
    parent_node_id: destination.parent_node_id,
  };
}

/** Put a new page or folder in the tree. */
export async function addToTree(
  db: Db,
  author: Author,
  item: { folder_id: string } | { page_id: string },
  destination: TreeDestination,
) {
  const [node] = await db
    .insert(TreeNode)
    .values({
      ...item,
      node_type: "folder_id" in item ? "folder" : "page",
      user_id: author.userId,
      workspace_id: author.workspaceId,
    })
    .returning({ id: TreeNode.id });
  if (!node) throw new Error("The item was not added to the tree.");
  return insertEdge(db, author, node.id, destination);
}

/** A node's edge, with the ones around it and the destination to put it back. */
export async function locateNode(db: Db, workspaceId: string, nodeId: string) {
  await lockTree(db, workspaceId);
  const found = await db.query.TreeEdge.findFirst({
    columns: { parent_node_id: true },
    where: { node_id: nodeId, workspace_id: workspaceId },
  });
  const siblings =
    found && (await readSiblings(db, workspaceId, found.parent_node_id));
  const index = siblings?.findIndex(({ node_id }) => node_id === nodeId) ?? -1;
  const edge = siblings?.[index];
  if (!siblings || !edge)
    throw new TRPCError({ code: "NOT_FOUND", message: "Item not found" });
  const { parent_node_id } = edge;
  const above = siblings[index - 1];
  const place: TreeDestination = above
    ? { anchor_edge_id: above.id, parent_node_id, position: "after" }
    : { parent_node_id };
  return {
    edge,
    others: siblings.filter((sibling) => sibling !== edge),
    place,
  };
}

/** Take a node out of its place, and close the gap it leaves. */
export async function detachNode(db: Db, workspaceId: string, nodeId: string) {
  const { edge, others, place } = await locateNode(db, workspaceId, nodeId);
  const nowhere = {
    next_edge_id: null,
    parent_node_id: null,
    prev_edge_id: null,
  };
  await db.update(TreeEdge).set(nowhere).where(eq(TreeEdge.id, edge.id));
  await writeSiblings(db, workspaceId, place.parent_node_id, others);
  return { edge: { ...edge, ...nowhere }, place };
}
