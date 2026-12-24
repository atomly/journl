import { and, eq, sql } from "@acme/db";
import {
  ExploreRefreshOutbox,
  ExploreSnapshot,
  ExploreState,
} from "@acme/db/schema";
import { ALGORITHM_VERSION } from "@acme/graph/config";
import type { TRPCContext } from "~/trpc/trpc";

/** Must run in the same transaction as the authored change. */
export async function markExploreDirty(
  tx: TRPCContext["db"],
  workspaceId: string,
) {
  const [state] = await tx
    .insert(ExploreState)
    .values({ source_revision: 1, workspace_id: workspaceId })
    .onConflictDoUpdate({
      set: {
        dirty_at: sql`now()`,
        source_revision: sql`${ExploreState.source_revision} + 1`,
      },
      target: ExploreState.workspace_id,
    })
    .returning({ revision: ExploreState.source_revision });
  await tx
    .insert(ExploreRefreshOutbox)
    .values({ revision: state!.revision, workspace_id: workspaceId })
    .onConflictDoUpdate({
      set: {
        requested_at: sql`now()`,
        revision: state!.revision,
      },
      target: ExploreRefreshOutbox.workspace_id,
    });
}

export async function ensureExploreState(
  database: TRPCContext["db"],
  workspaceId: string,
) {
  let [state] = await database
    .select()
    .from(ExploreState)
    .where(eq(ExploreState.workspace_id, workspaceId));
  if (!state) {
    await database
      .insert(ExploreState)
      .values({ workspace_id: workspaceId })
      .onConflictDoNothing();
    [state] = await database
      .select()
      .from(ExploreState)
      .where(eq(ExploreState.workspace_id, workspaceId));
  }
  if (!state) throw new Error("Explore owner no longer exists");
  if (
    state.active_snapshot_id &&
    state.source_revision === state.published_revision
  ) {
    const [snapshot] = await database
      .select({ version: ExploreSnapshot.algorithm_version })
      .from(ExploreSnapshot)
      .where(
        and(
          eq(ExploreSnapshot.workspace_id, workspaceId),
          eq(ExploreSnapshot.id, state.active_snapshot_id),
        ),
      );
    if (snapshot && snapshot.version !== ALGORITHM_VERSION) {
      const previous = state;
      const updated = await database.transaction(async (tx) => {
        const [next] = await tx
          .update(ExploreState)
          .set({
            dirty_at: sql`now()`,
            source_revision: sql`${ExploreState.source_revision} + 1`,
          })
          .where(
            and(
              eq(ExploreState.workspace_id, workspaceId),
              eq(ExploreState.source_revision, previous.source_revision),
              eq(ExploreState.active_snapshot_id, previous.active_snapshot_id!),
            ),
          )
          .returning();
        if (next)
          await tx
            .insert(ExploreRefreshOutbox)
            .values({
              revision: next.source_revision,
              workspace_id: workspaceId,
            })
            .onConflictDoUpdate({
              set: {
                dispatched_at: null,
                requested_at: sql`now()`,
                revision: next.source_revision,
              },
              target: ExploreRefreshOutbox.workspace_id,
            });
        return next;
      });
      if (updated) state = updated;
      else
        [state] = await database
          .select()
          .from(ExploreState)
          .where(eq(ExploreState.workspace_id, workspaceId));
    }
  }
  if (!state) throw new Error("Explore owner no longer exists");
  return state;
}

/** Always acquire before locking documents: publication takes the same owner lock. */
export async function lockExploreOwner(
  tx: TRPCContext["db"],
  workspaceId: string,
) {
  await tx
    .insert(ExploreState)
    .values({ workspace_id: workspaceId })
    .onConflictDoNothing();
  await tx
    .select({ id: ExploreState.workspace_id })
    .from(ExploreState)
    .where(eq(ExploreState.workspace_id, workspaceId))
    .for("update");
}
