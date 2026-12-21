import { and, eq } from "@acme/db";
import { Document, DocumentReference, zDocument } from "@acme/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";
import {
  commitDocument,
  openDocument,
  syncDocument,
} from "~/documents/collaboration";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { lockExploreOwner, markExploreDirty } from "~/explore/refresh";
import { editProcedure } from "../shared/edit-procedure";
import { protectedProcedure } from "../trpc";
import { detachDocumentPageEdges, lockTreeOwner } from "./tree-helpers";

const bytes = z
  .base64()
  .max(1_400_000)
  .transform((value) => Buffer.from(value, "base64"));

const documentProcedure = editProcedure.input(
  z.object({ documentId: z.uuid() }),
);

export const documentRouter = {
  /** Save one local edit. See `commitDocument` for how it is merged. */
  commit: documentProcedure
    .input(
      z.object({
        base: z.number().int().nonnegative(),
        id: z.uuid(),
        resumes: bytes.optional(),
        update: bytes,
      }),
    )
    .mutation(({ ctx, input: { protocol: _, ...write } }) =>
      commitDocument(ctx, write),
    ),
  delete: protectedProcedure
    .input(zDocument.pick({ id: true }))
    .mutation(async ({ ctx, input }) => {
      const result = await ctx.db.transaction(async (tx) => {
        await lockTreeOwner(tx, ctx.session.user.id);
        await lockExploreOwner(tx, ctx.session.user.id);
        const [owned] = await tx
          .select({ id: Document.id })
          .from(Document)
          .where(
            and(
              eq(Document.id, input.id),
              eq(Document.user_id, ctx.session.user.id),
            ),
          )
          .for("update");
        if (!owned) return [];

        // Cascading deletion clears foreign keys but cannot reconnect sibling edges.
        await detachDocumentPageEdges(tx, input.id, ctx.session.user.id);

        await tx
          .delete(DocumentReference)
          .where(
            and(
              eq(DocumentReference.user_id, ctx.session.user.id),
              eq(DocumentReference.target_document_id, input.id),
              eq(DocumentReference.target_identity, "route"),
            ),
          );
        await markExploreDirty(tx, ctx.session.user.id);
        return await tx
          .delete(Document)
          .where(
            and(
              eq(Document.id, input.id),
              eq(Document.user_id, ctx.session.user.id),
            ),
          )
          .returning();
      });
      await dispatchExploreRefresh(ctx.session.user.id);
      return result;
    }),
  /** Start editing a document. Returns its complete saved state. */
  open: documentProcedure.mutation(({ ctx, input }) =>
    openDocument(ctx, input.documentId),
  ),
  /** Fetch the edits a tab is missing, for example after a reconnect. */
  sync: documentProcedure
    .input(
      z.object({
        revision: z.number().int().min(-1),
        vector: bytes.optional(),
      }),
    )
    .query(({ ctx, input: { documentId, revision, vector } }) =>
      syncDocument(ctx, documentId, { revision, vector }),
    ),
} satisfies TRPCRouterRecord;
