import { and, asc, eq, sql } from "@acme/db";
import { user, Workspace, WorkspaceMember } from "@acme/db/schema";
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

/** The workspaces that a person can open, in their order. */
export function memberships(db: Db, userId: string, workspaceId?: string) {
  return db
    .select({
      icon: Workspace.icon,
      id: Workspace.id,
      isOriginal: Workspace.is_original,
      lastUsedAt: WorkspaceMember.last_used_at,
      name: Workspace.name,
      position: WorkspaceMember.position,
    })
    .from(WorkspaceMember)
    .innerJoin(Workspace, eq(Workspace.id, WorkspaceMember.workspace_id))
    .where(
      and(
        eq(WorkspaceMember.user_id, userId),
        eq(Workspace.owner_id, userId),
        workspaceId ? eq(Workspace.id, workspaceId) : undefined,
      ),
    )
    .orderBy(asc(WorkspaceMember.position), asc(Workspace.id));
}

/** The original workspace uses the account's existing content key. Never
 * recreate it after deletion if the account has other memberships. */
export async function listWorkspaces(db: Db, userId: string) {
  const rows = await memberships(db, userId);
  if (rows.length) return rows;
  return db.transaction(async (tx) => {
    await lockAccount(tx, userId);
    const existing = await memberships(tx, userId);
    if (existing.length) return existing;
    await tx.insert(Workspace).values({
      icon: "House",
      id: userId,
      is_original: true,
      name: "Personal",
      owner_id: userId,
    });
    await tx
      .insert(WorkspaceMember)
      .values({ position: 0, user_id: userId, workspace_id: userId });
    return memberships(tx, userId);
  });
}
export async function requireWorkspace(
  db: Db,
  userId: string,
  workspaceId?: string | null,
) {
  if (workspaceId) {
    const [row] = await memberships(db, userId, workspaceId);
    if (row) return row.id;
    // Only the original ID can bootstrap a new account on a direct link.
    if (workspaceId !== userId)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Workspace unavailable",
      });
  }
  const rows = await listWorkspaces(db, userId);
  const match = workspaceId
    ? rows.find((row) => row.id === workspaceId)
    : rows.reduce((a, b) =>
        (a.lastUsedAt?.getTime() ?? 0) >= (b.lastUsedAt?.getTime() ?? 0)
          ? a
          : b,
      );
  if (!match)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Workspace unavailable",
    });
  return match.id;
}

/** Attribution for internal writes where the caller holds the workspace key. */
export function workspaceOwner(workspaceId: string) {
  return sql<string>`(select ${Workspace.owner_id} from ${Workspace} where ${Workspace.id} = ${workspaceId})`;
}
