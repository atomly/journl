import { documentBlocks } from "@acme/document";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import z from "zod/v4";
import { protectedProcedure } from "../trpc";

export const documentRouter = {
  getById: protectedProcedure
    .input(z.object({ id: z.uuid() }))
    .query(async ({ ctx, input }) => {
      try {
        const document = await ctx.db.query.Document.findFirst({
          where: { id: input.id, workspace_id: ctx.workspaceId },
          with: {
            block_edges: true,
            block_nodes: true,
          },
        });

        if (!document) {
          return null;
        }

        return {
          ...document,
          blocks: documentBlocks(document.block_nodes, document.block_edges),
        };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        console.error("Database error in pages.byId:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch page",
        });
      }
    }),
} satisfies TRPCRouterRecord;
