import { decodeBytes } from "@acme/better-editor/collaboration/document-transport";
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

const bytes = z.base64().max(1_400_000);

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
      syncDocument(ctx, documentId, {
        revision,
        vector: vector === undefined ? undefined : decodeBytes(vector),
      }),
    ),
} satisfies TRPCRouterRecord;
