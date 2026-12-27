import { and, asc, eq, sql } from "@acme/db";
import type { DbTransaction } from "@acme/db/client";
import {
  Folder,
  JournalEntry,
  Page,
  user,
  Workspace,
  WorkspaceMember,
} from "@acme/db/schema";
import { createWorkspace as insertWorkspace } from "@acme/db/workspaces";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { lockExploreOwner } from "~/explore/refresh";
import type { WorkspaceIdentity } from "~/workspaces/identity";
import type { Db } from "./db";
import { lockTree } from "./tree/order";

/** Who makes a change, and in which workspace. */
export type Author = { userId: string; workspaceId: string };

const unavailable = () =>
  new TRPCError({ code: "NOT_FOUND", message: "Workspace unavailable" });

const listChanged = () =>
  new TRPCError({
    code: "CONFLICT",
    message: "The list of workspaces changed. Refresh and try again.",
  });

/**
 * Hold back other changes to the person's list of workspaces. Not a full lock:
 * everything that they write refers to their account, and must not wait here.
 */
async function lockAccount(db: DbTransaction, userId: string) {
  const [account] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .for("no key update");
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
    await insertWorkspace(tx, {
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
  if (!workspace) throw unavailable();
  return workspace.id;
}

/** Attribution for internal writes where the caller holds the workspace key. */
export function workspaceOwner(workspaceId: string) {
  return sql<string>`(select ${Workspace.owner_id} from ${Workspace} where ${Workspace.id} = ${workspaceId})`;
}

/** Which workspaces a search looks through. */
export const zReadFrom = z
  .union([z.literal("all"), z.array(z.uuid())])
  .optional()
  .describe('Workspaces to read, or "all". The open one if absent.');

/** The chosen workspaces, once it is clear that the person may read them. */
export async function readableWorkspaces(
  {
    db,
    session,
    workspaceId,
  }: { db: Db; session: { user: { id: string } }; workspaceId: string },
  readFrom: z.infer<typeof zReadFrom> = [workspaceId],
) {
  const workspaces = await listWorkspaces(db, session.user.id);
  if (readFrom === "all") return workspaces;
  const chosen = new Set(readFrom);
  const readable = workspaces.filter(({ id }) => chosen.has(id));
  if (readable.length !== chosen.size) throw unavailable();
  return readable;
}

/** How much a workspace holds, to show before deleting it. */
export async function countContents(db: Db, workspaceId: string) {
  const count = (table: typeof JournalEntry | typeof Folder | typeof Page) =>
    db.$count(table, eq(table.workspace_id, workspaceId));
  const [entries, folders, pages] = await Promise.all([
    count(JournalEntry),
    count(Folder),
    count(Page),
  ]);
  return { entries, folders, pages };
}

export async function createWorkspace(
  tx: DbTransaction,
  userId: string,
  identity: WorkspaceIdentity,
) {
  await lockAccount(tx, userId);
  const { id } = await insertWorkspace(tx, { ...identity, owner_id: userId });
  return { id };
}

export async function updateWorkspace(
  db: Db,
  userId: string,
  id: string,
  { icon, name }: WorkspaceIdentity,
) {
  const [workspace] = await db
    .update(Workspace)
    .set({ icon, name })
    .where(and(eq(Workspace.owner_id, userId), eq(Workspace.id, id)))
    .returning({ id: Workspace.id });
  if (!workspace) throw unavailable();
}

/**
 * Delete a workspace with everything in it. The last one stays.
 *
 * @param name - The name as the person saw it, so a rename in between stops this.
 * @returns The workspace to open instead.
 */
export async function deleteWorkspace(
  tx: DbTransaction,
  userId: string,
  { id, name }: { id: string; name: string },
) {
  await lockAccount(tx, userId);
  const workspaces = await listWorkspaces(tx, userId);
  const next = workspaces.find((row) => row.id !== id);
  if (!next || !workspaces.some((row) => row.id === id)) throw listChanged();
  // In the order of every writer, so that the two can't wait for each other.
  await lockTree(tx, id);
  await lockExploreOwner(tx, id);
  const [deleted] = await tx
    .delete(Workspace)
    .where(
      and(
        eq(Workspace.id, id),
        eq(Workspace.owner_id, userId),
        eq(Workspace.name, name),
      ),
    )
    .returning({ id: Workspace.id });
  if (!deleted) throw listChanged();
  return { workspaceId: next.id };
}

/** @param ids - All of the person's workspaces, in their new order. */
export async function reorderWorkspaces(
  tx: DbTransaction,
  userId: string,
  ids: string[],
) {
  await lockAccount(tx, userId);
  const current = await listWorkspaces(tx, userId);
  const chosen = new Set(ids);
  if (
    chosen.size !== ids.length ||
    current.length !== chosen.size ||
    current.some((row) => !chosen.has(row.id))
  )
    throw listChanged();
  for (const [position, workspaceId] of ids.entries()) {
    if (current[position]?.id !== workspaceId)
      await tx
        .update(WorkspaceMember)
        .set({ position })
        .where(membership({ userId, workspaceId }));
  }
}

/** Remember that the person opened a workspace, so they return to it. */
export async function visitWorkspace(db: Db, visitor: Author) {
  await db
    .update(WorkspaceMember)
    .set({ last_used_at: sql`now()` })
    .where(membership(visitor));
}

function membership({ userId, workspaceId }: Author) {
  return and(
    eq(WorkspaceMember.user_id, userId),
    eq(WorkspaceMember.workspace_id, workspaceId),
  );
}
