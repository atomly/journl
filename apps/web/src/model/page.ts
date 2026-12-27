import { alias, and, desc, eq, ilike, sql } from "@acme/db";
import type { DbTransaction } from "@acme/db/client";
import {
  BlockEdge,
  BlockNode,
  Folder,
  Page,
  TreeEdge,
  TreeNode,
} from "@acme/db/schema";
import { TRPCError } from "@trpc/server";
import { publishNewName } from "~/documents/mentions";
import { publishDocumentEvent } from "~/documents/publish-event";
import { lockExploreOwner, markExploreDirty } from "~/explore/refresh";
import { queueDocumentEmbedding } from "~/workflows/document-embedding-outbox";
import { rebuildReferenceProjection } from "./blocks";
import type { Db } from "./db";
import { createDocument } from "./document";
import { addToTree, lockTree, type TreeDestination } from "./tree/order";
import { findPlace, pageItem } from "./tree/read";
import type { Author } from "./workspace";

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "Page not found" });

/**
 * The workspace's pages with their folder, last edited first.
 *
 * @param search - Only pages with this in their title.
 */
export async function readPages(db: Db, workspaceId: string, search = "") {
  const ParentNode = alias(TreeNode, "parent_node");
  const rows = await db
    .select({
      edge_id: TreeEdge.id,
      folder_id: Folder.id,
      folder_name: Folder.name,
      node_id: TreeNode.id,
      page: Page,
      parent_node_id: TreeEdge.parent_node_id,
    })
    .from(Page)
    .leftJoin(TreeNode, eq(TreeNode.page_id, Page.id))
    .leftJoin(TreeEdge, eq(TreeEdge.node_id, TreeNode.id))
    .leftJoin(ParentNode, eq(ParentNode.id, TreeEdge.parent_node_id))
    .leftJoin(Folder, eq(Folder.id, ParentNode.folder_id))
    .where(
      and(
        eq(Page.workspace_id, workspaceId),
        search ? ilike(Page.title, `%${search}%`) : undefined,
      ),
    )
    .orderBy(desc(Page.updated_at), desc(Page.id));
  return rows.map(({ page, ...place }) => ({ ...page, ...place }));
}

/**
 * Add a page to the tree, at the top unless told otherwise. It takes over the
 * document it is given. Without one, it starts empty.
 */
export async function createPage(
  tx: DbTransaction,
  author: Author,
  {
    document_id,
    title,
    updated_at,
  }: Pick<typeof Page.$inferInsert, "title"> &
    Partial<Pick<typeof Page.$inferInsert, "document_id" | "updated_at">>,
  destination: TreeDestination = { parent_node_id: null },
) {
  await lockTree(tx, author.workspaceId);
  await markExploreDirty(tx, author.workspaceId);
  const [page] = await tx
    .insert(Page)
    .values({
      document_id: document_id ?? (await createDocument(tx, author)).id,
      title,
      updated_at,
      user_id: author.userId,
      workspace_id: author.workspaceId,
    })
    .returning();
  if (!page) throw new Error("The page was not created.");
  return pageItem(
    page,
    await addToTree(tx, author, { page_id: page.id }, destination),
  );
}

/** Copy a page with its writing, right below the original. */
export async function duplicatePage(
  tx: DbTransaction,
  author: Author,
  pageId: string,
) {
  const { workspaceId } = author;
  await lockTree(tx, workspaceId);
  const source = await tx.query.Page.findFirst({
    where: { id: pageId, workspace_id: workspaceId },
  });
  if (!source) throw notFound();
  const place = await findPlace(tx, workspaceId, { page_id: source.id });
  const document = await createDocument(tx, author);
  const item = await createPage(
    tx,
    author,
    { document_id: document.id, title: source.title },
    {
      anchor_edge_id: place?.edge_id,
      parent_node_id: place?.parent_node_id ?? null,
      position: "after",
    },
  );
  const blocks = await copyBlocks(
    tx,
    workspaceId,
    source.document_id,
    document.id,
  );
  // References and search text come from the copy, so they are never stale.
  await rebuildReferenceProjection(tx, workspaceId, document.id, blocks);
  await queueDocumentEmbedding(tx, {
    id: document.id,
    updatedAt: document.updated_at,
  });
  return {
    ...item,
    document: { id: document.id, updated_at: document.updated_at },
  };
}

/**
 * Change a page's title.
 *
 * @param expectedUpdatedAt - The version that the person renamed. A page that
 * has changed since keeps its title, so two renames can't overwrite each other.
 */
export async function renamePage(
  tx: DbTransaction,
  { userId, workspaceId }: Author,
  {
    expectedUpdatedAt,
    id,
    title,
  }: { expectedUpdatedAt: string; id: string; title: string },
) {
  const target = and(eq(Page.id, id), eq(Page.workspace_id, workspaceId));
  await lockExploreOwner(tx, workspaceId);
  const [current] = await tx.select().from(Page).where(target).for("update");
  if (!current) throw notFound();
  if (current.updated_at !== expectedUpdatedAt)
    throw new TRPCError({
      code: "CONFLICT",
      message: "This page changed elsewhere. Your title has been kept.",
    });
  const [page] = await tx
    .update(Page)
    .set({
      title,
      updated_at: sql`greatest(clock_timestamp(), ${Page.updated_at} + interval '1 microsecond')`,
    })
    .where(target)
    .returning();
  if (!page) throw notFound();
  await markExploreDirty(tx, workspaceId);
  await publishDocumentEvent(tx, {
    documentId: page.document_id,
    type: "title",
  });
  await publishNewName(tx, { documentId: page.document_id, userId });
  return page;
}

/** Copy the blocks of one document to another. The copies get their own IDs. */
async function copyBlocks(
  tx: DbTransaction,
  workspaceId: string,
  from: string,
  to: string,
) {
  const blocks = await tx
    .select()
    .from(BlockNode)
    .where(
      and(
        eq(BlockNode.workspace_id, workspaceId),
        eq(BlockNode.document_id, from),
      ),
    );
  if (!blocks.length) return [];
  const copyIds = new Map(
    blocks.map((block) => [block.id, crypto.randomUUID()]),
  );
  const copyOf = (id: string) => {
    const copyId = copyIds.get(id);
    if (!copyId) throw new Error(`Block ${id} was not copied.`);
    return copyId;
  };
  const copies = blocks.map((block) => ({
    ...block,
    document_id: to,
    id: copyOf(block.id),
    parent_id: block.parent_id ? (copyIds.get(block.parent_id) ?? null) : null,
  }));
  await tx.insert(BlockNode).values(copies);
  const edges = await tx
    .select()
    .from(BlockEdge)
    .where(
      and(
        eq(BlockEdge.workspace_id, workspaceId),
        eq(BlockEdge.document_id, from),
      ),
    );
  if (edges.length)
    await tx.insert(BlockEdge).values(
      edges.map((edge) => ({
        ...edge,
        document_id: to,
        from_id: copyOf(edge.from_id),
        to_id: copyOf(edge.to_id),
      })),
    );
  return copies;
}
