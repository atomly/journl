import { eq, max } from "drizzle-orm";
import type { DbTransaction } from "../client.ts";
import { Workspace, WorkspaceMember } from "../schema.ts";

type DbInstance = typeof import("../client.ts").db | DbTransaction;

/** Create a workspace, last in its owner's order. */
export async function createWorkspace(
  db: DbInstance,
  values: typeof Workspace.$inferInsert,
) {
  return await db.transaction(async (tx) => {
    const [workspace] = await tx.insert(Workspace).values(values).returning();
    if (!workspace) throw new Error("The workspace was not created.");
    const [last] = await tx
      .select({ position: max(WorkspaceMember.position) })
      .from(WorkspaceMember)
      .where(eq(WorkspaceMember.user_id, workspace.owner_id));
    const [member] = await tx
      .insert(WorkspaceMember)
      .values({
        position: (last?.position ?? -1) + 1,
        user_id: workspace.owner_id,
        workspace_id: workspace.id,
      })
      .returning();
    if (!member) throw new Error("The workspace has no member.");
    return { ...workspace, ...member };
  });
}
