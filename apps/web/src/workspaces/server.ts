import { and, asc, eq, sql } from "@acme/db";
import { user, Workspace, WorkspaceMember } from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { TRPCError } from "@trpc/server";
import type { TRPCContext } from "~/trpc/trpc";

type Db = TRPCContext["db"];

export async function lockAccount(db: Db, userId: string) {
  const [account] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .for("update");
  if (!account) throw new TRPCError({ code: "UNAUTHORIZED" });
}

/** The person's workspaces, in their order. */
export function listWorkspaces(db: Db, userId: string) {
  return db
    .select({
      icon: Workspace.icon,
      id: Workspace.id,
      lastUsedAt: WorkspaceMember.last_used_at,
      name: Workspace.name,
      position: WorkspaceMember.position,
    })
    .from(WorkspaceMember)
    .innerJoin(Workspace, eq(Workspace.id, WorkspaceMember.workspace_id))
    .where(
      and(eq(WorkspaceMember.user_id, userId), eq(Workspace.owner_id, userId)),
    )
    .orderBy(asc(WorkspaceMember.position), asc(Workspace.id));
}

/** The workspaces to open Journl with. A new account gets its first one here. */
export async function openWorkspaces(db: Db, userId: string) {
  const workspaces = await listWorkspaces(db, userId);
  if (workspaces.length) return workspaces;
  return await db.transaction(async (tx) => {
    await lockAccount(tx, userId);
    // Another tab can have made it while this one waited.
    const existing = await listWorkspaces(tx, userId);
    if (existing.length) return existing;
    await createWorkspace(tx, {
      icon: "House",
      name: "Personal",
      owner_id: userId,
    });
    return await listWorkspaces(tx, userId);
  });
}

/** Check that the person may use a workspace. */
export async function requireWorkspace(
  db: Db,
  userId: string,
  workspaceId: string,
) {
  const [workspace] = await db
    .select({ id: Workspace.id })
    .from(WorkspaceMember)
    .innerJoin(Workspace, eq(Workspace.id, WorkspaceMember.workspace_id))
    .where(
      and(
        eq(WorkspaceMember.user_id, userId),
        eq(WorkspaceMember.workspace_id, workspaceId),
        eq(Workspace.owner_id, userId),
      ),
    );
  if (!workspace)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Workspace unavailable",
    });
  return workspace.id;
}

/** Attribution for internal writes where the caller holds the workspace key. */
export function workspaceOwner(workspaceId: string) {
  return sql<string>`(select ${Workspace.owner_id} from ${Workspace} where ${Workspace.id} = ${workspaceId})`;
}
