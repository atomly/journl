import { alias, and, desc, eq, ilike, sql } from "@acme/db";
import type { DbTransaction } from "@acme/db/client";
import {
  BlockEdge,
  BlockNode,
  Document,
  DocumentCollaboration,
  DocumentCommit,
  Folder,
  Page,
  TreeEdge,
  TreeNode,
} from "@acme/db/schema";
import { documentBlocks } from "@acme/document";
import { TRPCError } from "@trpc/server";
import { canEditDocument } from "~/documents/access";
import { pageRenamed } from "~/events/definitions";
import { events } from "~/events/server";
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
  const copy = await copyRows(tx, workspaceId, source.document_id);
  const document = await createDocument(
    tx,
    author,
    documentBlocks(copy.nodes, copy.edges),
  );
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
  const target = { document_id: document.id };
  const nodes = copy.nodes.map((node) => ({ ...node, ...target }));
  if (nodes.length) await tx.insert(BlockNode).values(nodes);
  if (copy.edges.length)
    await tx
      .insert(BlockEdge)
      .values(copy.edges.map((edge) => ({ ...edge, ...target })));
  // References and search text come from the copy, so they are never stale.
  await rebuildReferenceProjection(tx, workspaceId, document.id, nodes);
  await queueDocumentEmbedding(tx, {
    id: document.id,
    updatedAt: document.updated_at,
  });
  return {
    ...item,
    document: { id: document.id, updated_at: document.updated_at },
  };
}

/** A new title for a page, and the title that the person saw and replaced. */
export type Rename = {
  /** The document of the page, as for edits. */
  documentId: string;
  /** Made by the browser. It sends the same one again after a lost answer. */
  id: string;
  replaces: string;
  title: string;
};

/**
 * Change a page's title, if it is still the one that the person replaced.
 *
 * A rename is saved once, however often it arrives. Its ID is kept with the
 * saved value, which only a note from before 2027 can lack.
 *
 * It asks for the account, not the workspace. The page can move while a rename
 * waits on a device.
 *
 * @returns The title that the page has now. If `saved` is false, somebody else
 *   renamed the page, and nothing changed.
 */
export async function renamePage(
  tx: DbTransaction,
  userId: string,
  { documentId, id, replaces, title }: Rename,
) {
  const target = and(eq(Page.document_id, documentId), canEditDocument(userId));
  const [found] = await tx
    .select({ home: Page.workspace_id })
    .from(Page)
    .innerJoin(Document, eq(Document.id, Page.document_id))
    .where(target);
  if (!found) throw notFound();
  await lockExploreOwner(tx, found.home);
  const [current] = await tx
    .select({ opened: DocumentCollaboration.document_id, page: Page })
    .from(Page)
    .innerJoin(Document, eq(Document.id, Page.document_id))
    .leftJoin(
      DocumentCollaboration,
      eq(DocumentCollaboration.document_id, Page.document_id),
    )
    .where(target)
    .for("update", { of: Page });
  if (!current) throw notFound();
  if (current.page.workspace_id !== found.home)
    throw new TRPCError({
      code: "TIMEOUT",
      message: "The page moved to another workspace. Try again.",
    });
  const keepsIds = current.opened !== null;
  const answer = (page: typeof Page.$inferSelect, saved: boolean) => ({
    keepsIds,
    saved,
    title: page.title,
    updated_at: page.updated_at,
    workspace_id: page.workspace_id,
  });
  const isRepeated =
    keepsIds &&
    (await tx.$count(
      DocumentCommit,
      and(
        eq(DocumentCommit.document_id, documentId),
        eq(DocumentCommit.id, id),
      ),
    )) > 0;
  if (isRepeated) return answer(current.page, true);
  const isNamed = current.page.title === title;
  if (!isNamed && current.page.title !== replaces)
    return answer(current.page, false);
  if (keepsIds)
    await tx.insert(DocumentCommit).values({ document_id: documentId, id });
  if (isNamed) return answer(current.page, true);
  const [page] = await tx
    .update(Page)
    .set({
      title,
      // Always later than before, so that a tab never shows an older name.
      updated_at: sql`greatest(clock_timestamp(), ${Page.updated_at} + interval '1 microsecond')`,
    })
    .where(eq(Page.id, current.page.id))
    .returning();
  if (!page) throw notFound();
  await markExploreDirty(tx, page.workspace_id);
  await events.publish(
    pageRenamed,
    { documentId },
    { to: page.workspace_id, tx },
  );
  return answer(page, true);
}

/** The rows of a document for a copy of it. Its blocks get their own IDs. */
async function copyRows(tx: DbTransaction, workspaceId: string, from: string) {
  const blocks = await tx
    .select()
    .from(BlockNode)
    .where(
      and(
        eq(BlockNode.workspace_id, workspaceId),
        eq(BlockNode.document_id, from),
      ),
    );
  const copyIds = new Map(
    blocks.map((block) => [block.id, crypto.randomUUID()]),
  );
  const copyOf = (id: string) => {
    const copyId = copyIds.get(id);
    if (!copyId) throw new Error(`Block ${id} was not copied.`);
    return copyId;
  };
  const nodes = blocks.map((block) => ({
    ...block,
    id: copyOf(block.id),
    parent_id: block.parent_id ? (copyIds.get(block.parent_id) ?? null) : null,
  }));
  const edges = await tx
    .select()
    .from(BlockEdge)
    .where(
      and(
        eq(BlockEdge.workspace_id, workspaceId),
        eq(BlockEdge.document_id, from),
      ),
    );
  return {
    edges: edges.map((edge) => ({
      ...edge,
      from_id: copyOf(edge.from_id),
      to_id: copyOf(edge.to_id),
    })),
    nodes,
  };
}
