import { zDocument } from "@acme/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { deleteDocument } from "~/model/document";
import { workspaceProcedure } from "../trpc";

/** Notes are read and saved at `/api/editor`, see `documents/editor-server.ts`. */
export const documentRouter = {
  delete: workspaceProcedure
    .input(zDocument.pick({ id: true }))
    .mutation(async ({ ctx, input }) => {
      const deleted = await ctx.db.transaction((tx) =>
        deleteDocument(tx, ctx.workspaceId, input.id),
      );
      await dispatchExploreRefresh(ctx.workspaceId);
      return deleted;
    }),
} satisfies TRPCRouterRecord;
