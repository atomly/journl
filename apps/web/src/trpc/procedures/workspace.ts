import { and, count, eq, sql } from "@acme/db";
import {
  Folder,
  JournalEntry,
  Page,
  Workspace,
  WorkspaceMember,
} from "@acme/db/schema";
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
import { accountProcedure, protectedProcedure } from "../trpc";
import { zTreeDestination } from "./tree-helpers";

const id = z.string().min(1);
const target = z.object({ id });
function conflict(): never {
  throw new TRPCError({
    code: "CONFLICT",
    message: "The list of workspaces changed. Refresh and try again.",
  });
}

export const workspaceRouter = {
  counts: accountProcedure.input(target).query(async ({ ctx, input }) => {
    const selected = await requireWorkspace(
      ctx.db,
      ctx.session.user.id,
      input.id,
    );
    async function total(
      table: typeof Page | typeof Folder | typeof JournalEntry,
    ) {
      const [row] = await ctx.db
        .select({ n: count() })
        .from(table)
        .where(eq(table.workspace_id, selected));
      return row?.n ?? 0;
    }
    return {
      entries: await total(JournalEntry),
      folders: await total(Folder),
      pages: await total(Page),
    };
  }),
  create: accountProcedure.input(workspaceIdentity).mutation(({ ctx, input }) =>
    ctx.db.transaction(async (tx) => {
      const userId = ctx.session.user.id;
      await lockAccount(tx, userId);
      const rows = await listWorkspaces(tx, userId);
      const position = (rows.at(-1)?.position ?? -1) + 1;
      const [created] = await tx
        .insert(Workspace)
        .values({ ...input, owner_id: userId })
        .returning();
      if (!created) conflict();
      await tx
        .insert(WorkspaceMember)
        .values({ position, user_id: userId, workspace_id: created.id });
      return {
        icon: created.icon,
        id: created.id,
        isOriginal: false,
        lastUsedAt: null,
        name: created.name,
        position,
      };
    }),
  ),
  list: accountProcedure.query(({ ctx }) =>
    listWorkspaces(ctx.db, ctx.session.user.id),
  ),
  move: protectedProcedure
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
      const paths = await ctx.db.transaction((tx) =>
        moveSubtree(tx, ctx.workspaceId, dest, input.nodeId, input.destination),
      );
      await Promise.all([
        dispatchExploreRefresh(ctx.workspaceId),
        dispatchExploreRefresh(dest),
      ]);
      return { paths };
    }),
  remove: accountProcedure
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
  reorder: accountProcedure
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
  update: accountProcedure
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
  visit: protectedProcedure.mutation(async ({ ctx }) => {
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
