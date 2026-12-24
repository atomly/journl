import { and, eq, sql } from "@acme/db";
import {
  Folder,
  JournalEntry,
  Page,
  Workspace,
  WorkspaceMember,
} from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { workspaceIdentity } from "~/workspaces/identity";
import { moveSubtree } from "~/workspaces/move";
import {
  listWorkspaces,
  lockAccount,
  requireWorkspace,
} from "~/workspaces/server";
import { authenticatedProcedure, workspaceProcedure } from "../trpc";
import { zTreeDestination } from "./tree-helpers";

const id = z.uuid();
const target = z.object({ id });
function conflict(): never {
  throw new TRPCError({
    code: "CONFLICT",
    message: "The list of workspaces changed. Refresh and try again.",
  });
}

export const workspaceRouter = {
  counts: authenticatedProcedure.input(target).query(async ({ ctx, input }) => {
    await requireWorkspace(ctx.db, ctx.session.user.id, input.id);
    const count = (table: typeof JournalEntry | typeof Folder | typeof Page) =>
      ctx.db.$count(table, eq(table.workspace_id, input.id));
    const [entries, folders, pages] = await Promise.all([
      count(JournalEntry),
      count(Folder),
      count(Page),
    ]);
    return { entries, folders, pages };
  }),
  create: authenticatedProcedure
    .input(workspaceIdentity)
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const userId = ctx.session.user.id;
        await lockAccount(tx, userId);
        const { id } = await createWorkspace(tx, {
          ...input,
          owner_id: userId,
        });
        return { id };
      }),
    ),
  list: authenticatedProcedure.query(({ ctx }) =>
    listWorkspaces(ctx.db, ctx.session.user.id),
  ),
  move: workspaceProcedure
    .input(
      z.object({
        destination: zTreeDestination.optional(),
        nodeId: z.uuid(),
        workspaceId: id,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const dest = await requireWorkspace(
        ctx.db,
        ctx.session.user.id,
        input.workspaceId,
      );
      const moved = await ctx.db.transaction((tx) =>
        moveSubtree(tx, ctx.workspaceId, dest, input.nodeId, input.destination),
      );
      await Promise.all([
        dispatchExploreRefresh(ctx.workspaceId),
        dispatchExploreRefresh(dest),
      ]);
      return moved;
    }),
  remove: authenticatedProcedure
    .input(target.extend({ name: z.string() }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const userId = ctx.session.user.id;
        await lockAccount(tx, userId);
        const current = await listWorkspaces(tx, userId);
        const fallback = current.find((row) => row.id !== input.id);
        if (!fallback || !current.some((row) => row.id === input.id))
          conflict();
        const [row] = await tx
          .delete(Workspace)
          .where(
            and(
              eq(Workspace.id, input.id),
              eq(Workspace.owner_id, userId),
              eq(Workspace.name, input.name),
            ),
          )
          .returning({ id: Workspace.id });
        if (!row) conflict();
        return { workspaceId: fallback.id };
      }),
    ),
  reorder: authenticatedProcedure
    .input(z.object({ ids: z.array(id).min(1) }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const userId = ctx.session.user.id;
        await lockAccount(tx, userId);
        const current = await listWorkspaces(tx, userId);
        const ids = new Set(input.ids);
        if (
          ids.size !== input.ids.length ||
          current.length !== ids.size ||
          current.some((row) => !ids.has(row.id))
        )
          conflict();
        for (const [position, workspaceId] of input.ids.entries()) {
          if (current[position]?.id !== workspaceId)
            await tx
              .update(WorkspaceMember)
              .set({ position })
              .where(
                and(
                  eq(WorkspaceMember.user_id, userId),
                  eq(WorkspaceMember.workspace_id, workspaceId),
                ),
              );
        }
      }),
    ),
  update: authenticatedProcedure
    .input(workspaceIdentity.extend({ id }))
    .mutation(async ({ ctx, input }) => {
      await requireWorkspace(ctx.db, ctx.session.user.id, input.id);
      const [row] = await ctx.db
        .update(Workspace)
        .set({ icon: input.icon, name: input.name })
        .where(
          and(
            eq(Workspace.owner_id, ctx.session.user.id),
            eq(Workspace.id, input.id),
          ),
        )
        .returning({ id: Workspace.id });
      if (!row) throw new TRPCError({ code: "NOT_FOUND" });
    }),
  visit: workspaceProcedure.mutation(async ({ ctx }) => {
    await ctx.db
      .update(WorkspaceMember)
      .set({ last_used_at: sql`now()` })
      .where(
        and(
          eq(WorkspaceMember.user_id, ctx.session.user.id),
          eq(WorkspaceMember.workspace_id, ctx.workspaceId),
        ),
      );
  }),
} satisfies TRPCRouterRecord;
