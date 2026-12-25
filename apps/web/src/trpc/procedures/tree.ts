import { zInsertFolder } from "@acme/db/schema";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { createFolder, deleteFolder } from "~/model/folder";
import { createPage } from "~/model/page";
import { moveNode } from "~/model/tree/move";
import { zTreeDestination } from "~/model/tree/order";
import {
  findPlace,
  readChildren,
  readNestedPages,
  readPath,
} from "~/model/tree/read";
import {
  dispatchFolderDeletionCleanup,
  recoverFolderDeletionOutbox,
} from "~/workflows/folder-deletion-outbox";
import { workspaceProcedure } from "../trpc";

export const treeRouter = {
  createFolder: workspaceProcedure
    .input(
      z.object({
        destination: zTreeDestination,
        name: zInsertFolder.shape.name,
      }),
    )
    .mutation(({ ctx, input }) =>
      ctx.db.transaction((tx) =>
        createFolder(
          tx,
          { userId: ctx.session.user.id, workspaceId: ctx.workspaceId },
          input.name,
          input.destination,
        ),
      ),
    ),
  createPage: workspaceProcedure
    .input(
      z.object({
        destination: zTreeDestination,
        title: z.string().max(500),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { workspaceId } = ctx;
      const page = await ctx.db.transaction((tx) =>
        createPage(
          tx,
          { userId: ctx.session.user.id, workspaceId },
          { title: input.title },
          input.destination,
        ),
      );
      await dispatchExploreRefresh(workspaceId);
      return page;
    }),
  deleteFolder: workspaceProcedure
    .input(z.object({ folder_id: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const cleanupJobId = await ctx.db.transaction((tx) =>
        deleteFolder(tx, ctx.workspaceId, input.folder_id),
      );
      if (cleanupJobId) await dispatchFolderDeletionCleanup(cleanupJobId);
      return { deleted_folder_id: input.folder_id };
    }),
  getAncestorPath: workspaceProcedure
    .input(
      z.object({
        folder_id: z.uuid().optional(),
        node_id: z.uuid().optional(),
        page_id: z.uuid().optional(),
      }),
    )
    .query(async ({ ctx, input: { folder_id, node_id, page_id } }) => {
      const item = folder_id ? { folder_id } : page_id && { page_id };
      const nodeId =
        node_id ??
        (item && (await findPlace(ctx.db, ctx.workspaceId, item))?.node_id);
      return nodeId ? readPath(ctx.db, ctx.workspaceId, nodeId) : [];
    }),
  getChildrenPaginated: workspaceProcedure
    .input(
      z.object({
        cursor: z.string().max(128).optional(),
        limit: z.number().min(1).max(50).default(10),
        parent_node_id: z.uuid().nullable().default(null),
      }),
    )
    .query(async ({ ctx, input: { cursor, limit, parent_node_id } }) => {
      if (!parent_node_id && !cursor)
        await recoverFolderDeletionOutbox(ctx.workspaceId);
      return readChildren(ctx.db, ctx.workspaceId, {
        cursor,
        limit,
        parentNodeId: parent_node_id,
      });
    }),
  getNestedPagesPaginated: workspaceProcedure
    .input(
      z.object({
        cursor: z.string().optional(),
        folder_id: z.uuid(),
        limit: z.number().min(1).max(50).default(20),
      }),
    )
    .query(async ({ ctx, input: { cursor, folder_id, limit } }) => {
      const folder = await findPlace(ctx.db, ctx.workspaceId, { folder_id });
      if (!folder)
        throw new TRPCError({ code: "NOT_FOUND", message: "Folder not found" });
      return readNestedPages(ctx.db, ctx.workspaceId, {
        cursor,
        limit,
        nodeId: folder.node_id,
      });
    }),
  moveItem: workspaceProcedure
    .input(z.object({ destination: zTreeDestination, node_id: z.uuid() }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction((tx) =>
        moveNode(tx, ctx.workspaceId, input.node_id, input.destination),
      ),
    ),
} satisfies TRPCRouterRecord;
