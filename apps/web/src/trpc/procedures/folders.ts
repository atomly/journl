import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";
import { readFolders, renameFolder } from "~/model/folder";
import { workspaceProcedure } from "../trpc";

export const foldersRouter = {
  getById: workspaceProcedure
    .input(z.object({ id: z.uuid() }))
    .query(async ({ ctx, input }) => {
      const [folder] = await readFolders(ctx.db, ctx.workspaceId, input.id);
      return folder ?? null;
    }),
  getByUser: workspaceProcedure.query(({ ctx }) =>
    readFolders(ctx.db, ctx.workspaceId),
  ),
  rename: workspaceProcedure
    .input(z.object({ id: z.uuid(), name: z.string().min(1).max(500) }))
    .mutation(({ ctx, input }) =>
      renameFolder(ctx.db, ctx.workspaceId, input.id, input.name),
    ),
} satisfies TRPCRouterRecord;
