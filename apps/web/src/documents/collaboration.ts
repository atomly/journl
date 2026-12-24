import {
  DocumentError,
  decodeBytes,
  encodeBytes,
} from "@acme/better-editor/collaboration/document-transport";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { and, eq } from "@acme/db";
import { DocumentCommit } from "@acme/db/schema";
import { journlDocument } from "@acme/document/definition";
import { TRPCError } from "@trpc/server";
import {
  type DocumentContext,
  documentAdapter,
  documentServer,
} from "./document-adapter";

/*
 * What the current browser session calls. It cannot send the base of a late
 * edit, so the server still looks that up here. Everything is saved through
 * `documentServer`, like the edits of an agent.
 */

const conflict = (message: string) =>
  new TRPCError({ code: "CONFLICT", message });

/** Tell the browser whether to give up, and what to show. */
async function answer<Result>(work: () => Promise<Result>) {
  try {
    return await work();
  } catch (cause) {
    if (!(cause instanceof DocumentError)) throw cause;
    throw cause.reason === "missing"
      ? new TRPCError({ cause, code: "NOT_FOUND" })
      : new TRPCError({
          cause,
          code: "BAD_REQUEST",
          message:
            "This edit could not be merged. Your unsaved edits are still in the editor.",
        });
  }
}

/** Return the saved shared state of a document, creating it on first use. */
export function openDocument(ctx: DocumentContext, documentId: string) {
  return answer(async () => {
    const { structureRevision: guardedRevision, ...saved } =
      await documentAdapter(ctx).load(documentId);
    return { ...saved, guardedRevision };
  });
}

/**
 * Return what a browser is missing.
 *
 * @param since.revision - Last revision the browser has, or -1 for none.
 * @param since.vector - Yjs state vector of the browser. With it, the response
 *   contains only the missing edits instead of the whole document.
 */
export async function syncDocument(
  ctx: DocumentContext,
  documentId: string,
  since: { revision: number; vector?: Uint8Array },
) {
  const { state, ...cursor } = await openDocument(ctx, documentId);
  if (since.revision > cursor.revision)
    throw conflict(
      "The saved version is older than this tab. Copy your unsaved edits before you reload.",
    );
  if (since.revision === cursor.revision) return { ...cursor, update: null };
  if (!since.vector) return { ...cursor, update: state };
  const shared = createCollaborativeDocument({
    definition: journlDocument,
    update: decodeBytes(state),
  });
  try {
    const missing = encodeBytes(shared.updateSince(since.vector));
    return {
      ...cursor,
      update: missing.length < state.length ? missing : state,
    };
  } finally {
    shared.destroy();
  }
}

/** A Yjs state vector that has nothing. This browser reads the rest itself. */
const NOTHING = encodeBytes(new Uint8Array([0]));

/**
 * Merge a write into a document and save it.
 *
 * @returns The latest revision. `appliedAsSent` means that nothing else was
 *   merged or repaired, so the writer already has the saved state.
 */
export function commitDocument(
  ctx: DocumentContext,
  write: {
    documentId: string;
    id: string;
    base: number;
    update: string;
    resumes?: string;
  },
): Promise<{ revision: number; appliedAsSent?: boolean }> {
  return answer(async () => {
    const server = documentServer(ctx);
    const sent = { ...write, stateVector: NOTHING };
    let receipt = await server.commit(sent);
    if (!receipt.saved) {
      const baseState = await stateAt(ctx.db, write.documentId, write.base);
      if (!baseState)
        throw conflict(
          "This document changed too much while you were away. Your unsaved edits are still in the editor.",
        );
      receipt = await server.commit({ ...sent, baseState });
    }
    const { revision, update } = receipt.latest;
    return { revision, ...(update === undefined && { appliedAsSent: true }) };
  });
}

/** Shared state at a past revision, if recent enough to have been kept. */
async function stateAt(
  db: DocumentContext["db"],
  documentId: string,
  revision: number,
) {
  const [next] = await db
    .select({ state: DocumentCommit.previous_state })
    .from(DocumentCommit)
    .where(
      and(
        eq(DocumentCommit.document_id, documentId),
        eq(DocumentCommit.revision, revision + 1),
      ),
    );
  return next?.state ?? undefined;
}
