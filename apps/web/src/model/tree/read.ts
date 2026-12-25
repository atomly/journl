import { createHash } from "node:crypto";
import { and, desc, eq, inArray, lt, or, sql } from "@acme/db";
import { Folder, Page, TreeEdge, TreeNode } from "@acme/db/schema";
import type { Db } from "../db";
import { readSiblings } from "./order";

const CURSOR_SEPARATOR = "|";

type Place = {
  edge_id: string;
  node_id: string;
  parent_node_id: string | null;
};

/** A folder as a row of the tree. */
export const folderItem = (
  folder: typeof Folder.$inferSelect,
  place: Place,
) => ({
  ...place,
  folder: { ...folder, ...place },
  kind: "folder" as const,
});

/** A page as a row of the tree. */
export const pageItem = (page: typeof Page.$inferSelect, place: Place) => ({
  ...place,
  kind: "page" as const,
  page: { ...page, ...place },
});

type TreeItem = ReturnType<typeof folderItem> | ReturnType<typeof pageItem>;

/** Where a page or folder is in the tree. */
export async function findPlace(
  db: Db,
  workspaceId: string,
  item: { folder_id: string } | { page_id: string },
) {
  const [place] = await db
    .select({
      edge_id: TreeEdge.id,
      node_id: TreeNode.id,
      parent_node_id: TreeEdge.parent_node_id,
    })
    .from(TreeNode)
    .innerJoin(TreeEdge, eq(TreeEdge.node_id, TreeNode.id))
    .where(
      and(
        eq(TreeNode.workspace_id, workspaceId),
        "folder_id" in item
          ? eq(TreeNode.folder_id, item.folder_id)
          : eq(TreeNode.page_id, item.page_id),
      ),
    );
  return place;
}

/** The pages and folders directly inside a folder, in their order. */
export async function readChildren(
  db: Db,
  workspaceId: string,
  {
    cursor,
    limit,
    parentNodeId,
  }: { cursor?: string; limit: number; parentNodeId: string | null },
) {
  const { edges, nextCursor, resetRequired } = paginateSiblings(
    await readSiblings(db, workspaceId, parentNodeId),
    cursor,
    limit,
  );
  if (!edges.length) return { items: [], nextCursor: undefined, resetRequired };
  const rows = await db
    .select({ folder: Folder, nodeId: TreeNode.id, page: Page })
    .from(TreeNode)
    .leftJoin(Folder, eq(Folder.id, TreeNode.folder_id))
    .leftJoin(Page, eq(Page.id, TreeNode.page_id))
    .where(
      and(
        eq(TreeNode.workspace_id, workspaceId),
        inArray(
          TreeNode.id,
          edges.map((edge) => edge.node_id),
        ),
      ),
    );
  const byNode = new Map(rows.map((row) => [row.nodeId, row]));
  const items = edges.flatMap((edge): TreeItem[] => {
    const row = byNode.get(edge.node_id);
    const place = {
      edge_id: edge.id,
      node_id: edge.node_id,
      parent_node_id: edge.parent_node_id,
    };
    if (row?.folder) return [folderItem(row.folder, place)];
    return row?.page ? [pageItem(row.page, place)] : [];
  });
  return { items, nextCursor, resetRequired };
}

/**
 * One page of the rows. The cursor also says how all of them were ordered, so
 * a change in between, even in another tab, starts over from the first page.
 */
export function paginateSiblings<T extends { id: string }>(
  siblings: T[],
  cursor: string | undefined,
  limit: number,
) {
  const revision = createHash("sha256")
    .update(siblings.map(({ id }) => id).join(","))
    .digest("hex");
  const [lastId, cursorRevision] = cursor?.split(CURSOR_SEPARATOR) ?? [];
  const resetRequired = !!cursor && cursorRevision !== revision;
  const start =
    cursor && !resetRequired
      ? siblings.findIndex(({ id }) => id === lastId) + 1
      : 0;
  const edges = siblings.slice(start, start + limit);
  return {
    edges,
    nextCursor:
      siblings.length > start + limit
        ? `${edges.at(-1)?.id}${CURSOR_SEPARATOR}${revision}`
        : undefined,
    resetRequired,
  };
}

/** The ancestors of a node, starting with itself. Cycles terminate. */
export async function ancestorNodeIds(
  db: Db,
  workspaceId: string,
  nodeId: string,
) {
  const rows = await db.execute<{ id: string }>(sql`
    WITH RECURSIVE path AS (
      SELECT ${TreeNode.id} AS id, ARRAY[${TreeNode.id}] AS visited
      FROM ${TreeNode}
      WHERE ${TreeNode.id} = ${nodeId} AND ${TreeNode.workspace_id} = ${workspaceId}
      UNION ALL
      SELECT parent.id, path.visited || parent.id
      FROM path
      JOIN ${TreeEdge} edge ON edge.node_id = path.id AND edge.workspace_id = ${workspaceId}
      JOIN ${TreeNode} parent ON parent.id = edge.parent_node_id AND parent.workspace_id = ${workspaceId}
      WHERE NOT parent.id = ANY(path.visited) AND cardinality(path.visited) < 128
    ) SELECT id FROM path ORDER BY cardinality(visited)
  `);
  return rows.map((row) => row.id);
}

/** The names on the way to a node, from the top down to itself. */
export async function readPath(db: Db, workspaceId: string, nodeId: string) {
  const nodeIds = (await ancestorNodeIds(db, workspaceId, nodeId)).reverse();
  if (!nodeIds.length) return [];
  const rows = await db
    .select({
      id: sql<string>`coalesce(${TreeNode.folder_id}, ${TreeNode.page_id})`,
      name: sql<string>`coalesce(${Folder.name}, ${Page.title})`,
      node_id: TreeNode.id,
      node_type: TreeNode.node_type,
    })
    .from(TreeNode)
    .leftJoin(Folder, eq(Folder.id, TreeNode.folder_id))
    .leftJoin(Page, eq(Page.id, TreeNode.page_id))
    .where(
      and(
        eq(TreeNode.workspace_id, workspaceId),
        inArray(TreeNode.id, nodeIds),
      ),
    );
  const byNode = new Map(rows.map((row) => [row.node_id, row]));
  return nodeIds.flatMap((id) => byNode.get(id) ?? []);
}

/** A node and everything inside it, at any depth, in no particular order. */
export async function readSubtree(db: Db, workspaceId: string, nodeId: string) {
  return [
    ...(await db.execute<{
      edge_id: string;
      folder_id: string | null;
      node_id: string;
      page_id: string | null;
      parent_node_id: string | null;
    }>(sql`
      WITH RECURSIVE subtree(id) AS (
        SELECT ${TreeEdge.node_id} FROM ${TreeEdge}
        WHERE ${TreeEdge.node_id} = ${nodeId} AND ${TreeEdge.workspace_id} = ${workspaceId}
        UNION
        SELECT edge.node_id FROM ${TreeEdge} edge
        JOIN subtree ON edge.parent_node_id = subtree.id
        WHERE edge.workspace_id = ${workspaceId}
      )
      SELECT edge.id AS edge_id, edge.parent_node_id, node.id AS node_id, node.folder_id, node.page_id
      FROM subtree
      JOIN ${TreeNode} node ON node.id = subtree.id AND node.workspace_id = ${workspaceId}
      JOIN ${TreeEdge} edge ON edge.node_id = subtree.id AND edge.workspace_id = ${workspaceId}
    `)),
  ];
}

/** Every page inside a folder, at any depth, last edited first. */
export async function readNestedPages(
  db: Db,
  workspaceId: string,
  { cursor, limit, nodeId }: { cursor?: string; limit: number; nodeId: string },
) {
  const places = new Map(
    (await readSubtree(db, workspaceId, nodeId)).flatMap(
      ({ edge_id, node_id, page_id, parent_node_id }) =>
        page_id ? [[page_id, { edge_id, node_id, parent_node_id }]] : [],
    ),
  );
  if (!places.size) return { items: [], nextCursor: undefined };
  const [updatedAt, id] = cursor?.split(CURSOR_SEPARATOR) ?? [];
  const pages = await db
    .select()
    .from(Page)
    .where(
      and(
        eq(Page.workspace_id, workspaceId),
        inArray(Page.id, [...places.keys()]),
        updatedAt && id
          ? or(
              lt(Page.updated_at, updatedAt),
              and(eq(Page.updated_at, updatedAt), lt(Page.id, id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(Page.updated_at), desc(Page.id))
    .limit(limit + 1);
  const items = pages.slice(0, limit).flatMap((page) => {
    const place = places.get(page.id);
    return place ? [{ ...page, ...place }] : [];
  });
  const last = pages.length > limit ? items.at(-1) : undefined;
  return {
    items,
    nextCursor: last && `${last.updated_at}${CURSOR_SEPARATOR}${last.id}`,
  };
}
