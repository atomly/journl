import { and, eq, lt, or, sql } from "@acme/db";
import { db } from "@acme/db/client";
import { ExploreRefreshOutbox } from "@acme/db/schema";
import { start } from "workflow/api";
import { runExploreRefresh } from "~/workflows/explore-refresh";

/** Outbox survives enqueue failures. Reads and cron both recover abandoned requests. */
export async function dispatchExploreRefresh(workspaceId: string) {
  try {
    const [request] = await db
      .update(ExploreRefreshOutbox)
      .set({ dispatched_at: sql`now()` })
      .where(
        and(
          eq(ExploreRefreshOutbox.workspace_id, workspaceId),
          or(
            sql`${ExploreRefreshOutbox.dispatched_at} is null`,
            lt(
              ExploreRefreshOutbox.dispatched_at,
              sql`now() - interval '2 minutes'`,
            ),
          ),
        ),
      )
      .returning();
    if (!request) return;
    try {
      await start(runExploreRefresh, [workspaceId]);
    } catch (error) {
      await db
        .update(ExploreRefreshOutbox)
        .set({ dispatched_at: null })
        .where(
          and(
            eq(ExploreRefreshOutbox.workspace_id, workspaceId),
            eq(ExploreRefreshOutbox.revision, request.revision),
          ),
        );
      console.error("Could not enqueue Explore refresh", { error });
    }
  } catch (error) {
    // The durable request already committed. An enqueue/connection failure must not
    // make a successful document save look unsuccessful; reads/cron recover it.
    console.error("Explore dispatch deferred to outbox recovery", { error });
  }
}

export async function recoverExploreOutbox() {
  const requests = await db
    .select({ workspaceId: ExploreRefreshOutbox.workspace_id })
    .from(ExploreRefreshOutbox)
    .where(
      or(
        sql`${ExploreRefreshOutbox.dispatched_at} is null`,
        lt(
          ExploreRefreshOutbox.dispatched_at,
          sql`now() - interval '2 minutes'`,
        ),
      ),
    )
    .orderBy(ExploreRefreshOutbox.requested_at)
    .limit(100);
  for (const request of requests)
    await dispatchExploreRefresh(request.workspaceId);
}
