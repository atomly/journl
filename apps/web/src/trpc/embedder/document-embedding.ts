import { and, eq } from "@acme/db";
import {
  Document,
  DocumentEmbedding,
  zInsertDocumentEmbedding,
} from "@acme/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import z from "zod/v4";
import { protectedProcedure } from "../trpc";

export const documentEmbeddingRouter = {
  embedDocument: protectedProcedure
    .input(
      z.object({
        document_id: z.uuid(),
        embeddings: z
          .array(
            zInsertDocumentEmbedding.omit({
              document_id: true,
              user_id: true,
              workspace_id: true,
            }),
          )
          .min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        await ctx.db.transaction(async (tx) => {
          const [home] = await tx
            .select({ id: Document.id })
            .from(Document)
            .where(
              and(
                eq(Document.id, input.document_id),
                eq(Document.workspace_id, ctx.workspaceId),
              ),
            )
            .for("update");
          if (!home) throw new TRPCError({ code: "NOT_FOUND" });
          await tx
            .delete(DocumentEmbedding)
            .where(
              and(
                eq(DocumentEmbedding.document_id, input.document_id),
                eq(DocumentEmbedding.workspace_id, ctx.workspaceId),
              ),
            );

          await tx.insert(DocumentEmbedding).values(
            input.embeddings.map((row) => ({
              ...row,
              document_id: home.id,
              user_id: ctx.session.user.id,
              workspace_id: ctx.workspaceId,
            })),
          );
        });
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error("Error embedding document 👀", error);

        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to embed document",
        });
      }
    }),
} satisfies TRPCRouterRecord;
