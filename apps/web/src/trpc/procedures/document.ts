import { DocumentError } from "@acme/better-editor/collaboration/document-transport";
import { zDocument } from "@acme/db/schema";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";
import { documentServer } from "~/documents/document-adapter";
import { maxWriteSize } from "~/documents/protocol";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { deleteDocument } from "~/model/document";
import { editProcedure } from "../shared/edit-procedure";
import { workspaceProcedure } from "../trpc";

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
      const deleted = await ctx.db.transaction((tx) =>
        deleteDocument(tx, ctx.workspaceId, input.id),
      );
      await dispatchExploreRefresh(ctx.workspaceId);
      return deleted;
    }),
  /** Read what a browser is missing, for example after a reconnect. */
  read: documentProcedure
    .input(z.object({ stateVector: bytes }))
    .query(({ ctx, input: { documentId, stateVector } }) =>
      answer(documentServer(ctx).read(documentId, stateVector)),
    ),
} satisfies TRPCRouterRecord;
