import { DocumentError } from "@acme/better-editor/collaboration/document-transport";
import { and, eq } from "@acme/db";
import { Document, DocumentReference, zDocument } from "@acme/db/schema";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";
import { documentServer } from "~/documents/document-adapter";
import { maxWriteSize } from "~/documents/protocol";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { lockExploreOwner, markExploreDirty } from "~/explore/refresh";
import { editProcedure } from "../shared/edit-procedure";
import { workspaceProcedure } from "../trpc";
import { detachDocumentPageEdges, lockTreeOwner } from "./tree-helpers";

const bytes = z.base64().max(maxWriteSize);

/**
 * What a browser's `DocumentTransport` calls. The merge rules are in
 * `documentServer`.
 */
const documentProcedure = editProcedure
  .input(
    z.object({
      /**
       * The account that typed the edits. Someone else may have signed in
       * since, in another tab. Their account must not decide what happens.
       */
      account: z.string(),
      documentId: z.uuid(),
    }),
  )
  .use(({ ctx, input, next }) => {
    if (input.account !== ctx.session?.user.id)
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "Another account is signed in.",
      });
    return next();
  });

/** Tell the browser whether trying again can help. */
async function answer<Result>(result: Promise<Result>) {
  try {
    return await result;
  } catch (cause) {
    if (!(cause instanceof DocumentError)) throw cause;
    throw new TRPCError({
      cause,
      code: cause.reason === "missing" ? "NOT_FOUND" : "BAD_REQUEST",
    });
  }
}

export const documentRouter = {
  /** Save one edit. */
  commit: documentProcedure
    .input(
      z.object({
        base: z.number().int().nonnegative(),
        baseState: bytes.optional(),
        id: z.uuid(),
        resumes: bytes.optional(),
        stateVector: bytes,
        update: bytes,
      }),
    )
    .mutation(({ ctx, input: { account: _, protocol: __, ...write } }) =>
      answer(documentServer(ctx).commit(write)),
    ),
  delete: workspaceProcedure
    .input(zDocument.pick({ id: true }))
    .mutation(async ({ ctx, input }) => {
      const result = await ctx.db.transaction(async (tx) => {
        await lockTreeOwner(tx, ctx.workspaceId);
        await lockExploreOwner(tx, ctx.workspaceId);
        const [owned] = await tx
          .select({ id: Document.id })
          .from(Document)
          .where(
            and(
              eq(Document.id, input.id),
              eq(Document.workspace_id, ctx.workspaceId),
            ),
          )
          .for("update");
        if (!owned) return [];

        // Cascading deletion clears foreign keys but cannot reconnect sibling edges.
        await detachDocumentPageEdges(tx, input.id, ctx.workspaceId);

        await tx
          .delete(DocumentReference)
          .where(
            and(
              eq(DocumentReference.workspace_id, ctx.workspaceId),
              eq(DocumentReference.target_document_id, input.id),
              eq(DocumentReference.target_identity, "route"),
            ),
          );
        await markExploreDirty(tx, ctx.workspaceId);
        return await tx
          .delete(Document)
          .where(
            and(
              eq(Document.id, input.id),
              eq(Document.workspace_id, ctx.workspaceId),
            ),
          )
          .returning();
      });
      await dispatchExploreRefresh(ctx.workspaceId);
      return result;
    }),
  /** Read what a browser is missing, for example after a reconnect. */
  read: documentProcedure
    .input(z.object({ stateVector: bytes }))
    .query(({ ctx, input: { documentId, stateVector } }) =>
      answer(documentServer(ctx).read(documentId, stateVector)),
    ),
} satisfies TRPCRouterRecord;
