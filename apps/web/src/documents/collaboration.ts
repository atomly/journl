import { randomUUID } from "node:crypto";
import {
  mergeWrite as mergeCollaborativeWrite,
  WriteMergeError,
} from "@acme/better-editor/collaboration/merge-write";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { and, eq, isNotNull, lte } from "@acme/db";
import {
  BlockEdge,
  BlockNode,
  Document,
  DocumentCollaboration,
  DocumentCommit,
} from "@acme/db/schema";
import {
  applyDocumentOperations,
  type DocumentOperation,
  documentBlocks,
  parseBlock,
} from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { emptyDocumentState } from "@acme/document/empty-document";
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

/** Recent commits that keep the state before them. Older late edits that move blocks conflict. */
const RETAINED_STATES = 32;

type Context = Pick<TRPCContext, "db" | "session" | "afterResponse">;

const conflict = (message: string) =>
  new TRPCError({ code: "CONFLICT", message });
const encode = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const decode = (state: string) => Buffer.from(state, "base64");

function requireUser(ctx: Context) {
  if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED" });
  return ctx.session.user.id;
}

/**
 * Lock a document for writing after checking access.
 *
 * Explore is the graph view of a workspace's notes. It reads all of its
 * documents at once when it publishes a snapshot, and holds one lock per
 * workspace while doing so. Every writer takes that lock first and the document second.
 * Using the same order everywhere prevents deadlocks.
 */
async function lockDocument(
  tx: TRPCContext["db"],
  documentId: string,
  userId: string,
) {
  const access = editableDocument(documentId, userId);
  const [found] = await tx
    .select({ home: Document.workspace_id })
    .from(Document)
    .where(access);
  if (!found) throw new TRPCError({ code: "NOT_FOUND" });
  await lockExploreOwner(tx, found.home);
  const [document] = await tx
    .select()
    .from(Document)
    .where(access)
    .for("update");
  if (!document) throw new TRPCError({ code: "NOT_FOUND" });
  if (document.workspace_id !== found.home)
    throw new TRPCError({
      // The browser sends the edit again, and then locks the right workspace.
      code: "TIMEOUT",
      message: "The document moved to another workspace. Try again.",
    });
  return document;
}

async function readCollaboration(
  db: TRPCContext["db"],
  documentId: string,
  userId: string,
) {
  const [row] = await db
    .select({
      documentId: DocumentCollaboration.document_id,
      guardedRevision: DocumentCollaboration.structure_revision,
      revision: DocumentCollaboration.revision,
      state: DocumentCollaboration.state,
    })
    .from(DocumentCollaboration)
    .innerJoin(Document, eq(Document.id, DocumentCollaboration.document_id))
    .where(editableDocument(documentId, userId));
  return row;
}

/**
 * Return the saved shared state of a document, creating it from the stored
 * blocks on first use. Safe to call again, and from several tabs at once.
 */
export async function openDocument(ctx: Context, documentId: string) {
  const userId = requireUser(ctx);
  const existing = await readCollaboration(ctx.db, documentId, userId);
  if (existing) return existing;
  return ctx.db.transaction(async (tx) => {
    await lockDocument(tx, documentId, userId);
    const created = await readCollaboration(tx, documentId, userId);
    if (created) return created;
    const nodes = await tx
      .select()
      .from(BlockNode)
      .where(eq(BlockNode.document_id, documentId));
    const edges = await tx
      .select()
      .from(BlockEdge)
      .where(eq(BlockEdge.document_id, documentId));
    const state = encode(sharedState(documentBlocks(nodes, edges), documentId));
    await tx
      .insert(DocumentCollaboration)
      .values({ document_id: documentId, state });
    return { documentId, guardedRevision: 0, revision: 0, state };
  });
}

function emptyParagraph() {
  return parseBlock({ id: randomUUID(), type: "paragraph" });
}

/**
 * The first shared state of a document. Without blocks, it is the seeded empty
 * document that browsers also build, so a browser can type before this runs
 * and every tab's first keystrokes land in one paragraph.
 */
function sharedState(
  blocks: ReturnType<typeof documentBlocks>,
  documentId: string,
) {
  if (!blocks) return emptyDocumentState(documentId);
  const shared = createCollaborativeDocument({
    blocks,
    definition: journlDocument,
  });
  try {
    return shared.snapshot();
  } finally {
    shared.destroy();
  }
}

/**
 * Return what a browser is missing.
 *
 * @param since.revision - Last revision the browser has, or -1 for none.
 * @param since.vector - Yjs state vector of the browser. With it, the response
 *   contains only the missing edits instead of the whole document.
 */
export async function syncDocument(
  ctx: Context,
  documentId: string,
  since: { revision: number; vector?: Uint8Array },
) {
  const saved = await readCollaboration(ctx.db, documentId, requireUser(ctx));
  if (!saved) throw new TRPCError({ code: "NOT_FOUND" });
  const { state, ...cursor } = saved;
  if (since.revision > cursor.revision)
    throw conflict(
      "The saved version is older than this tab. Copy your unsaved edits before you reload.",
    );
  if (since.revision === cursor.revision) return { ...cursor, update: null };
  if (!since.vector) return { ...cursor, update: state };
  const shared = createCollaborativeDocument({
    definition: journlDocument,
    update: decode(state),
  });
  try {
    const missing = encode(shared.updateSince(since.vector));
    return {
      ...cursor,
      update: missing.length < state.length ? missing : state,
    };
  } finally {
    shared.destroy();
  }
}

/** One write to a document. People and agents send exactly the same thing. */
export type DocumentWrite = {
  documentId: string;
  /** Chosen by the writer. Repeating an ID returns the first result. */
  id: string;
  /** Revision the writer was looking at. */
  base: number;
  /** Yjs update produced on top of `base`. */
  update: Uint8Array;
  /**
   * Shared state at `base`, for server-side writers that kept it. Without it
   * the state comes from recent commits, which a long generation can outlive.
   */
  baseState?: Uint8Array;
  /**
   * The part of `update` that repeats edits that were already saved, because
   * the writer typed on before seeing what they were merged with.
   */
  resumes?: Uint8Array;
};

/** Result of a write. */
export type DocumentReceipt = {
  revision: number;
  /**
   * Nothing else was merged or repaired, so the writer already has the saved
   * state and can skip a sync.
   */
  appliedAsSent?: boolean;
};

/**
 * Merge a write into a document and save it.
 *
 * Within one transaction this merges the Yjs update, checks structural
 * conflicts, updates the block rows used by the rest of the app, records the
 * commit, and announces the new revision to every open tab.
 *
 * @param signal - Cancels the write if it aborts before the transaction commits.
 */
export async function commitDocument(
  ctx: Context,
  write: DocumentWrite,
  signal?: AbortSignal,
): Promise<DocumentReceipt> {
  const userId = requireUser(ctx);
  const { receipt, embed } = await ctx.db.transaction(async (tx) => {
    const document = await lockDocument(tx, write.documentId, userId);
    const [shared] = await tx
      .select()
      .from(DocumentCollaboration)
      .where(eq(DocumentCollaboration.document_id, document.id));
    if (!shared) throw new TRPCError({ code: "NOT_FOUND" });
    const [repeated] = await tx
      .select({ revision: DocumentCommit.revision })
      .from(DocumentCommit)
      .where(
        and(
          eq(DocumentCommit.document_id, document.id),
          eq(DocumentCommit.id, write.id),
        ),
      );
    if (repeated) return { embed: false, receipt: repeated };
    if (write.base > shared.revision)
      throw conflict("This tab is ahead of the saved document.");

    const merged = await mergeWrite(tx, shared, write);
    const embed = merged.transactions.length
      ? await saveMergedBlocks(tx, document, merged.transactions)
      : false;
    const revision = shared.revision + 1;
    await tx
      .update(DocumentCollaboration)
      .set({
        revision,
        state: merged.state,
        ...(merged.structural && { structure_revision: revision }),
      })
      .where(eq(DocumentCollaboration.document_id, document.id));
    await tx.insert(DocumentCommit).values({
      document_id: document.id,
      id: write.id,
      previous_state: shared.state,
      revision,
    });
    await tx
      .update(DocumentCommit)
      .set({ previous_state: null })
      .where(
        and(
          eq(DocumentCommit.document_id, document.id),
          lte(DocumentCommit.revision, revision - RETAINED_STATES),
          isNotNull(DocumentCommit.previous_state),
        ),
      );
    await publishDocumentEvent(tx, {
      documentId: document.id,
      type: "revision",
    });
    signal?.throwIfAborted();
    return {
      embed,
      receipt: {
        revision,
        ...(write.base === shared.revision &&
          !merged.repaired && { appliedAsSent: true }),
      },
    };
  });
  if (embed)
    ctx.afterResponse?.(() => dispatchDocumentEmbedding(write.documentId));
  return receipt;
}

/**
 * Apply a write to the saved state in memory.
 *
 * @throws CONFLICT when the write is too old to merge with newer edits, and
 *   BAD_REQUEST when it is not a valid update. Nothing has been saved in either
 *   case, so the writer still has its unsaved edits.
 */
async function mergeWrite(
  tx: TRPCContext["db"],
  shared: typeof DocumentCollaboration.$inferSelect,
  write: DocumentWrite,
) {
  let merged: Awaited<
    ReturnType<typeof mergeCollaborativeWrite<typeof journlDocument>>
  >;
  try {
    merged = await mergeCollaborativeWrite({
      ancestor: () =>
        write.baseState ?? stateAt(tx, shared.document_id, write.base),
      definition: journlDocument,
      resumes: write.resumes,
      stale: write.base < shared.revision,
      state: decode(shared.state),
      structureChanged: write.base < shared.structure_revision,
      update: write.update,
    });
  } catch (error) {
    if (!(error instanceof WriteMergeError)) throw error;
    throw error.reason === "invalid"
      ? new TRPCError({
          code: "BAD_REQUEST",
          message:
            "This edit could not be merged. Your unsaved edits are still in the editor.",
        })
      : conflict(
          "This document changed too much while you were away. Your unsaved edits are still in the editor.",
        );
  }
  // A new document starts with a paragraph that only exists in the shared
  // state. Save it along with the first edit.
  const saved =
    shared.revision === 0 && !(await hasBlocks(tx, shared.document_id))
      ? []
      : merged.before;
  return {
    repaired: merged.repaired,
    state: encode(merged.state),
    structural: merged.structural,
    // Merging can reorganize Yjs text without changing any block. The state
    // still has to be saved, but there are no block rows to update.
    transactions: documentSaveTransactions(saved, merged.after),
  };
}

/** Shared state at a past revision, if recent enough to have been kept. */
async function stateAt(
  tx: TRPCContext["db"],
  documentId: string,
  revision: number,
) {
  const [next] = await tx
    .select({ state: DocumentCommit.previous_state })
    .from(DocumentCommit)
    .where(
      and(
        eq(DocumentCommit.document_id, documentId),
        eq(DocumentCommit.revision, revision + 1),
      ),
    );
  return next?.state ? decode(next.state) : undefined;
}

async function hasBlocks(tx: TRPCContext["db"], documentId: string) {
  const [block] = await tx
    .select({ id: BlockNode.id })
    .from(BlockNode)
    .where(eq(BlockNode.document_id, documentId))
    .limit(1);
  return Boolean(block);
}

/** @returns Whether a new embedding workflow must be started. */
async function saveMergedBlocks(
  tx: TRPCContext["db"],
  document: Document,
  transactions: ReturnType<typeof documentSaveTransactions>,
) {
  const saved = await saveBlocks(tx, document, transactions);
  return queueDocumentEmbedding(tx, saved);
}

/**
 * Prepare a document for a server-side writer, such as an AI agent.
 *
 * The writer works from the version it read while people keep typing. Its result
 * is turned into an ordinary Yjs update and committed like any other edit, so
 * the same conflict rules apply and open tabs receive it the same way.
 */
export async function openServerDraft(ctx: Context, documentId: string) {
  const { revision: base, state } = await openDocument(ctx, documentId);
  const baseState = decode(state);
  const edit = <T>(
    run: (
      doc: ReturnType<
        typeof createCollaborativeDocument<typeof journlDocument>
      >,
    ) => T,
  ) => {
    const replica = createCollaborativeDocument({
      definition: journlDocument,
      update: baseState,
    });
    try {
      return run(replica);
    } finally {
      replica.destroy();
    }
  };
  return {
    /** Blocks the writer should work from. */
    blocks: edit((replica) => replica.blocks()),
    /** Save the writer's operations, which apply to `blocks`. */
    async commit(
      id: string,
      operations: readonly DocumentOperation[],
      signal?: AbortSignal,
    ): Promise<{ changed: boolean; revision: number }> {
      const update = edit((replica) => {
        const cleared = !applyDocumentOperations(replica.blocks(), operations)
          .length;
        return replica.edit([
          ...operations,
          // An editor always needs one block to type in.
          ...(cleared
            ? [
                {
                  afterId: null,
                  block: emptyParagraph(),
                  parentId: null,
                  type: "insert" as const,
                },
              ]
            : []),
        ]);
      });
      if (!update) return { changed: false, revision: base };
      const { revision } = await commitDocument(
        ctx,
        { base, baseState, documentId, id, update },
        signal,
      );
      return { changed: true, revision };
    },
  };
}
