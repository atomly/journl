import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { moveToWorkspace } from "~/model/tree/move";
import { zTreeDestination } from "~/model/tree/order";
import {
  countContents,
  createWorkspace,
  deleteWorkspace,
  listWorkspaces,
  reorderWorkspaces,
  requireWorkspace,
  updateWorkspace,
  visitWorkspace,
} from "~/model/workspace";
import { workspaceIdentity } from "~/workspaces/identity";
import { authenticatedProcedure, workspaceProcedure } from "../trpc";

const target = z.object({ id: z.uuid() });

export const workspaceRouter = {
  counts: authenticatedProcedure
    .input(target)
    .query(async ({ ctx, input }) =>
      countContents(
        ctx.db,
        await requireWorkspace(ctx.db, ctx.session.user.id, input.id),
      ),
    ),
  create: authenticatedProcedure
    .input(workspaceIdentity)
    .mutation(({ ctx, input }) =>
      ctx.db.transaction((tx) =>
        createWorkspace(tx, ctx.session.user.id, input),
      ),
    ),
  list: authenticatedProcedure.query(({ ctx }) =>
    listWorkspaces(ctx.db, ctx.session.user.id),
  ),
  move: workspaceProcedure
    .input(
      z.object({
        destination: zTreeDestination.optional(),
        nodeId: z.uuid(),
        workspaceId: z.uuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const destination = await requireWorkspace(
        ctx.db,
        ctx.session.user.id,
        input.workspaceId,
      );
      const moved = await ctx.db.transaction((tx) =>
        moveToWorkspace(
          tx,
          ctx.workspaceId,
          destination,
          input.nodeId,
          input.destination,
        ),
      );
      await Promise.all([
        dispatchExploreRefresh(ctx.workspaceId),
        dispatchExploreRefresh(destination),
      ]);
      return moved;
    }),
  remove: authenticatedProcedure
    .input(target.extend({ name: z.string() }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction((tx) =>
        deleteWorkspace(tx, ctx.session.user.id, input),
      ),
    ),
  reorder: authenticatedProcedure
    .input(z.object({ ids: z.array(z.uuid()).min(1) }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction((tx) =>
        reorderWorkspaces(tx, ctx.session.user.id, input.ids),
      ),
    ),
  update: authenticatedProcedure
    .input(workspaceIdentity.extend(target.shape))
    .mutation(({ ctx, input }) =>
      updateWorkspace(ctx.db, ctx.session.user.id, input.id, input),
    ),
  visit: workspaceProcedure.mutation(({ ctx }) =>
    visitWorkspace(ctx.db, {
      userId: ctx.session.user.id,
      workspaceId: ctx.workspaceId,
    }),
  ),
} satisfies TRPCRouterRecord;
