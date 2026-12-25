import {
  createDocumentServer,
  type DocumentAdapter,
  type DocumentChange,
  type StoredDocument,
} from "@acme/better-editor/collaboration/document-server";
import { createDocumentSnapshot } from "@acme/better-editor/collaboration/document-snapshot";
import { DocumentError } from "@acme/better-editor/collaboration/document-transport";
import { and, eq } from "@acme/db";
import {
  BlockEdge,
  BlockNode,
  Document,
  DocumentCollaboration,
  DocumentCommit,
} from "@acme/db/schema";
import { DocumentReadError, documentBlocks } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { emptyDocument } from "@acme/document/empty-document";
import { TRPCError } from "@trpc/server";
import { lockExploreOwner } from "~/explore/refresh";
import { saveBlocks } from "~/trpc/shared/block-transaction";
import type { TRPCContext } from "~/trpc/trpc";
import {
  dispatchDocumentEmbedding,
  queueDocumentEmbedding,
} from "~/workflows/document-embedding-outbox";
import { editableDocument } from "./access";
import { publishDocumentEvent } from "./publish-event";
import { documentSaveTransactions } from "./save-transactions";

type Database = TRPCContext["db"];
export type DocumentContext = Pick<
  TRPCContext,
  "db" | "session" | "afterResponse"
>;

/** Read, merge and save the documents that this person may edit. */
export function documentServer(ctx: DocumentContext) {
  return createDocumentServer({
    adapter: documentAdapter(ctx),
    definition: journlDocument,
  });
}

/**
 * The saved copy of a document, for a view that can say that it is damaged.
 *
 * @returns Null if the stored blocks cannot be read. They are unchanged.
 */
export async function loadReadableDocument(
  ctx: DocumentContext,
  documentId: string,
) {
  try {
    return await documentServer(ctx).load(documentId);
  } catch (error) {
    if (error instanceof DocumentReadError) return null;
    throw error;
  }
}

/** Where Journl keeps documents. See `documentServer` for editing them. */
export function documentAdapter(
  ctx: DocumentContext,
): DocumentAdapter<typeof journlDocument> {
  if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED" });
  const userId = ctx.session.user.id;
  return {
    load: (documentId) => loadDocument(ctx.db, documentId, userId),
    async transaction(documentId, run) {
      let embed = false;
      const result = await ctx.db.transaction(async (tx) => {
        const document = await lockDocument(tx, documentId, userId);
        embed = false;
        return run({
          hasWrite: (writeId) => hasCommit(tx, documentId, writeId),
          load: () => readOrCreate(tx, documentId, userId),
          async save(change, writeId) {
            embed = await saveChange(tx, document, change, writeId);
          },
        });
      });
      if (embed)
        ctx.afterResponse?.(() => dispatchDocumentEmbedding(documentId));
      return result;
    },
  };
}

/**
 * Lock a document for writing after checking access.
 *
 * Explore is the graph view of a workspace's notes. It reads all of its
 * documents at once when it publishes a snapshot, and holds one lock per
 * workspace while doing so. Every writer takes that lock first and the document second.
 * Using the same order everywhere prevents deadlocks.
 */
async function lockDocument(tx: Database, documentId: string, userId: string) {
  const access = editableDocument(documentId, userId);
  const [found] = await tx
    .select({ home: Document.workspace_id })
    .from(Document)
    .where(access);
  if (!found) throw new DocumentError("missing");
  await lockExploreOwner(tx, found.home);
  const [document] = await tx
    .select()
    .from(Document)
    .where(access)
    .for("update");
  if (!document) throw new DocumentError("missing");
  if (document.workspace_id !== found.home)
    throw new TRPCError({
      // The browser sends the edit again, and then locks the right workspace.
      code: "TIMEOUT",
      message: "The document moved to another workspace. Try again.",
    });
  return document;
}

async function readStored(
  db: Database,
  documentId: string,
  userId: string,
): Promise<StoredDocument | undefined> {
  const [stored] = await db
    .select({
      documentId: DocumentCollaboration.document_id,
      revision: DocumentCollaboration.revision,
      state: DocumentCollaboration.state,
      structureRevision: DocumentCollaboration.structure_revision,
    })
    .from(DocumentCollaboration)
    .innerJoin(Document, eq(Document.id, DocumentCollaboration.document_id))
    .where(editableDocument(documentId, userId));
  return stored;
}

/**
 * Read a document, creating its shared state from the stored blocks on first
 * use. Safe to call again, and from several tabs at once.
 */
async function loadDocument(
  db: Database,
  documentId: string,
  userId: string,
): Promise<StoredDocument> {
  const stored = await readStored(db, documentId, userId);
  if (stored) return stored;
  return db.transaction(async (tx) => {
    await lockDocument(tx, documentId, userId);
    return readOrCreate(tx, documentId, userId);
  });
}

/** Only call this while holding the document's lock. */
async function readOrCreate(
  tx: Database,
  documentId: string,
  userId: string,
): Promise<StoredDocument> {
  const stored = await readStored(tx, documentId, userId);
  if (stored) return stored;
  const nodes = await tx
    .select()
    .from(BlockNode)
    .where(eq(BlockNode.document_id, documentId));
  const edges = await tx
    .select()
    .from(BlockEdge)
    .where(eq(BlockEdge.document_id, documentId));
  const blocks = documentBlocks(nodes, edges);
  const snapshot = blocks
    ? createDocumentSnapshot({
        blocks,
        definition: journlDocument,
        documentId,
      })
    : emptyDocument(documentId);
  await tx
    .insert(DocumentCollaboration)
    .values({ document_id: documentId, state: snapshot.state });
  return { ...snapshot, structureRevision: 0 };
}

async function hasCommit(tx: Database, documentId: string, id: string) {
  const [commit] = await tx
    .select({ id: DocumentCommit.id })
    .from(DocumentCommit)
    .where(
      and(
        eq(DocumentCommit.document_id, documentId),
        eq(DocumentCommit.id, id),
      ),
    );
  return Boolean(commit);
}

/**
 * Store a merged write with everything Journl derives from it: block rows,
 * references, pending embeddings and the announcement to open tabs.
 *
 * @returns Whether a new embedding workflow must be started.
 */
async function saveChange(
  tx: Database,
  document: Document,
  { after, before, stored, update }: DocumentChange<typeof journlDocument>,
  id: string,
) {
  const { revision, state, structureRevision } = stored;
  // A new document starts with a paragraph that only exists in the shared
  // state. Save it along with the first edit.
  const isFirst = revision === 1 && !(await hasBlocks(tx, document.id));
  // Merging can reorganize Yjs text without changing any block. The state
  // still has to be saved, but there are no block rows to update.
  const rows = documentSaveTransactions(isFirst ? [] : before, after);
  const embed =
    rows.length > 0 &&
    (await queueDocumentEmbedding(tx, await saveBlocks(tx, document, rows)));
  await tx.insert(DocumentCommit).values({ document_id: document.id, id });
  await tx
    .update(DocumentCollaboration)
    .set({ revision, state, structure_revision: structureRevision })
    .where(eq(DocumentCollaboration.document_id, document.id));
  await publishDocumentEvent(tx, {
    documentId: document.id,
    revision,
    type: "revision",
    update,
  });
  return embed;
}

async function hasBlocks(tx: Database, documentId: string) {
  const [block] = await tx
    .select({ id: BlockNode.id })
    .from(BlockNode)
    .where(eq(BlockNode.document_id, documentId))
    .limit(1);
  return Boolean(block);
}
