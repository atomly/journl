import { randomUUID } from "node:crypto";
import { and, eq, sql } from "@acme/db";
import * as schema from "@acme/db/schema";
import {
  BlockNode,
  BlockSearchText,
  Document,
  DocumentReference,
  ExploreCluster,
  ExploreClusterLineage,
  ExploreClusterMember,
  ExploreClusterSnapshot,
  ExploreRefreshOutbox,
  ExploreSnapshot,
  ExploreState,
  Page,
  user,
} from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { beforeAll, expect, test, vi } from "vitest";
import { createPostgresFixture } from "../testing/postgres";
import { markExploreDirty } from "./refresh";
import {
  getCluster,
  getClusterMap,
  listClusterMembers,
  listClusterSources,
  listClusters,
  listRecentNotes,
  listSourceContexts,
} from "./service";
import { refreshExploreSnapshot } from "./snapshots";

vi.mock("./dispatch", () => ({
  dispatchExploreRefresh: vi.fn(),
}));
const fixture = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@acme/db/client", () => ({
  get db() {
    return fixture.db;
  },
}));
const { db, queries } = createPostgresFixture({
  BlockNode,
  BlockSearchText,
  Document,
  DocumentReference,
  ExploreCluster,
  ExploreClusterLineage,
  ExploreClusterMember,
  ExploreClusterSnapshot,
  ExploreClusterSource: schema.ExploreClusterSource,
  ExploreRefreshOutbox,
  ExploreSnapshot,
  ExploreState,
  JournalEntry: schema.JournalEntry,
  Page,
  user,
});
fixture.db = db;
const integration = test;
const owner = `explore-test-${randomUUID()}`;
const workspaceId = randomUUID();
const otherWorkspaceId = randomUUID();
const other = `explore-test-${randomUUID()}`;
const ids = Array.from({ length: 4 }, () => randomUUID());
const blocks = ids.map(() => randomUUID());
const sourceKey = "external:test-resource";
let clusterId = "";
let originalSnapshot = "";
beforeAll(async () => {
  await db.transaction(async (tx) => {
    await tx.insert(user).values(
      [owner, other].map((id) => ({
        email: `${id}@example.invalid`,
        id,
        name: "Explore integration fixture",
      })),
    );
    for (const [owner_id, id] of [
      [owner, workspaceId],
      [other, otherWorkspaceId],
    ] as const)
      await createWorkspace(tx, {
        icon: "House",
        id,
        name: "Personal",
        owner_id,
      });
    await tx
      .insert(Document)
      .values(
        ids.map((id) => ({ id, user_id: owner, workspace_id: workspaceId })),
      );
    await tx.insert(Page).values(
      ids.map((id, i) => ({
        document_id: id,
        title: i === 0 ? "Testing threads" : `Fixture note ${i}`,
        user_id: owner,
        workspace_id: workspaceId,
      })),
    );
    await tx.insert(BlockNode).values(
      blocks.map((id, i) => ({
        data: {
          content: [{ text: "A supporting passage", type: "text" }],
          type: "paragraph",
        },
        document_id: ids[i]!,
        id,
        user_id: owner,
        workspace_id: workspaceId,
      })),
    );
    await tx.insert(BlockSearchText).values(
      blocks.map((id, i) => ({
        block_id: id,
        document_id: ids[i]!,
        search_text: "A supporting passage",
        user_id: owner,
        workspace_id: workspaceId,
      })),
    );
    await tx.insert(DocumentReference).values([
      {
        occurrence_path: "/0",
        presentation: "link",
        source_block_id: blocks[0]!,
        source_document_id: ids[0]!,
        target_block_id: blocks[1]!,
        target_document_id: ids[1]!,
        target_key: `document:${ids[1]}#block:${blocks[1]}`,
        target_kind: "document",
        user_id: owner,
        workspace_id: workspaceId,
      },
      {
        occurrence_path: "/1",
        presentation: "card",
        source_block_id: blocks[0]!,
        source_document_id: ids[0]!,
        target_key: sourceKey,
        target_kind: "external",
        target_url: "https://example.com/resource",
        user_id: owner,
        workspace_id: workspaceId,
      },
    ]);
    await markExploreDirty(tx, workspaceId);
  });
}, 30000);

integration(
  "publishes an atomic snapshot, retries idempotently, and keeps block-reference edges",
  async () => {
    expect(await refreshExploreSnapshot(workspaceId)).toBe("published");
    expect(await refreshExploreSnapshot(workspaceId)).toBe("current");
    const threads = await listClusters(db, workspaceId, { limit: 12 });
    expect(threads.items).toHaveLength(1);
    expect(threads.items[0]?.primaryCount).toBe(2);
    expect(threads.refreshing).toBe(false);
    clusterId = threads.items[0]!.id;
    originalSnapshot = threads.snapshotId!;
    const map = await getClusterMap(db, workspaceId, clusterId);
    expect(
      map.graph.edges.find((edge) => edge.toKey === `document:${ids[1]}`)
        ?.sources[0]?.excerpt,
    ).toBe("A supporting passage");
    const resources = await listClusterSources(db, workspaceId, {
      clusterId,
      limit: 20,
    });
    expect(resources.items[0]?.documentCount).toBe(1);
    const contexts = await listSourceContexts(db, workspaceId, {
      clusterId,
      key: sourceKey,
      limit: 20,
    });
    expect(contexts.items[0]?.href).toContain(`#block=${blocks[0]}`);
  },
  30000,
);
integration(
  "server pagination visits every note exactly once and rejects other owners",
  async () => {
    const first = await listClusterMembers(db, workspaceId, {
      clusterId,
      limit: 1,
      role: "primary",
    });
    expect(first.items[0]?.evidence.length).toBeGreaterThan(0);
    expect(first.items[0]?.evidence[0]?.excerpt).toBe("A supporting passage");
    const second = await listClusterMembers(db, workspaceId, {
      clusterId,
      cursor: first.nextCursor,
      limit: 1,
      role: "primary",
    });
    expect(
      new Set([...first.items, ...second.items].map((n) => n.id)).size,
    ).toBe(2);
    expect(second.nextCursor).toBeUndefined();
    await expect(
      listClusterMembers(db, otherWorkspaceId, {
        clusterId,
        cursor: first.nextCursor,
        limit: 1,
        role: "primary",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      getCluster(db, otherWorkspaceId, clusterId),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(
      (await getClusterMap(db, otherWorkspaceId, clusterId)).graph.nodes,
    ).toEqual([]);
    const unlinked = await listRecentNotes(db, workspaceId, {
      limit: 1,
      sort: "latest",
      unlinkedOnly: true,
    });
    expect(unlinked.total).toBe(2);
    expect(unlinked.nextCursor).toBeDefined();
  },
  30000,
);
integration(
  "ownership and one-primary-membership constraints reject corrupt writes",
  async () => {
    await expect(
      db.insert(ExploreClusterMember).values({
        cluster_id: clusterId,
        document_id: ids[2]!,
        role: "primary",
        snapshot_id: originalSnapshot,
        workspace_id: otherWorkspaceId,
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(ExploreClusterMember).values({
        cluster_id: clusterId,
        document_id: ids[0]!,
        role: "primary",
        snapshot_id: originalSnapshot,
        workspace_id: workspaceId,
      }),
    ).rejects.toThrow();
  },
  30000,
);
integration(
  "rollback cannot enqueue a refresh or advance the revision",
  async () => {
    const [before] = await db
      .select()
      .from(ExploreState)
      .where(eq(ExploreState.workspace_id, workspaceId));
    await expect(
      db.transaction(async (tx) => {
        await markExploreDirty(tx, workspaceId);
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");
    const [after] = await db
      .select()
      .from(ExploreState)
      .where(eq(ExploreState.workspace_id, workspaceId));
    expect(after?.source_revision).toBe(before?.source_revision);
    expect(
      await db
        .select()
        .from(ExploreRefreshOutbox)
        .where(eq(ExploreRefreshOutbox.workspace_id, workspaceId)),
    ).toEqual([]);
  },
  30000,
);
integration(
  "leased owners reject duplicate workers and expired leases recover",
  async () => {
    await db.transaction(async (tx) => {
      await markExploreDirty(tx, workspaceId);
      await tx
        .update(ExploreState)
        .set({
          lease_token: randomUUID(),
          lease_until: sql`now() + interval '1 minute'`,
        })
        .where(eq(ExploreState.workspace_id, workspaceId));
    });
    expect(await refreshExploreSnapshot(workspaceId)).toBe("busy");
    await db
      .update(ExploreState)
      .set({ lease_until: sql`now() - interval '1 second'` })
      .where(eq(ExploreState.workspace_id, workspaceId));
    expect(await refreshExploreSnapshot(workspaceId)).toBe("published");
    const summary = await getCluster(db, workspaceId, clusterId);
    expect(summary.summary?.id).toBe(clusterId);
  },
  30000,
);
integration(
  "manual names survive refresh and expired cursors request a restart",
  async () => {
    await db
      .update(ExploreCluster)
      .set({ manual_name: "My chosen name" })
      .where(
        and(
          eq(ExploreCluster.id, clusterId),
          eq(ExploreCluster.workspace_id, workspaceId),
        ),
      );
    const oldPage = await listClusterMembers(db, workspaceId, {
      clusterId,
      limit: 1,
      role: "primary",
    });
    await db.transaction(async (tx) => {
      await markExploreDirty(tx, workspaceId);
    });
    await refreshExploreSnapshot(workspaceId);
    expect((await getCluster(db, workspaceId, clusterId)).summary?.name).toBe(
      "My chosen name",
    );
    await db
      .delete(ExploreSnapshot)
      .where(
        and(
          eq(ExploreSnapshot.workspace_id, workspaceId),
          eq(ExploreSnapshot.id, oldPage.snapshotId!),
        ),
      );
    const expired = await listClusterMembers(db, workspaceId, {
      clusterId,
      cursor: oldPage.nextCursor,
      limit: 1,
      role: "primary",
    });
    expect(expired.restartRequired).toBe(true);
    expect(expired.items).toEqual([]);
  },
  30000,
);
integration(
  "retired identities resolve through multiple generations without crossing owners",
  async () => {
    const ancestor = randomUUID();
    const intermediate = randomUUID();
    await db.insert(ExploreCluster).values([
      {
        id: ancestor,
        retired_at: new Date().toISOString(),
        workspace_id: workspaceId,
      },
      {
        id: intermediate,
        retired_at: new Date().toISOString(),
        workspace_id: workspaceId,
      },
    ]);
    await db.insert(ExploreClusterLineage).values([
      { from_id: ancestor, to_id: intermediate, workspace_id: workspaceId },
      { from_id: intermediate, to_id: clusterId, workspace_id: workspaceId },
      { from_id: intermediate, to_id: ancestor, workspace_id: workspaceId },
    ]);
    expect((await getCluster(db, workspaceId, ancestor)).successors).toEqual([
      { id: clusterId, name: "My chosen name" },
    ]);
    await expect(
      getCluster(db, otherWorkspaceId, ancestor),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  },
  30000,
);
integration(
  "retired threads paginate every successor with exact counts",
  async () => {
    const ancestor = randomUUID();
    const successors = Array.from({ length: 26 }, () => randomUUID());
    const [state] = await db
      .select()
      .from(ExploreState)
      .where(eq(ExploreState.workspace_id, workspaceId));
    const snapshotId = state?.active_snapshot_id;
    if (!snapshotId) throw new Error("Fixture snapshot missing");
    await db.insert(ExploreCluster).values(
      [ancestor, ...successors].map((id) => ({
        id,
        workspace_id: workspaceId,
      })),
    );
    await db.insert(ExploreClusterSnapshot).values(
      successors.map((id, i) => ({
        cluster_id: id,
        generated_name: `Successor ${i}`,
        primary_count: 0,
        related_count: 0,
        representatives: [],
        snapshot_id: snapshotId,
        source_count: 0,
        workspace_id: workspaceId,
      })),
    );
    await db.insert(ExploreClusterLineage).values(
      successors.map((id) => ({
        from_id: ancestor,
        kind: "split" as const,
        to_id: id,
        workspace_id: workspaceId,
      })),
    );
    const first = await getCluster(db, workspaceId, ancestor);
    expect(first.successorTotal).toBe(26);
    expect(first.successors).toHaveLength(24);
    expect(first.nextSuccessorCursor).toBeTruthy();
    // Future seed and recursive transitions must not alter a cursor's snapshot.
    await db.insert(ExploreClusterLineage).values([
      {
        from_id: ancestor,
        kind: "merge",
        source_revision: first.revision + 1,
        to_id: clusterId,
        workspace_id: workspaceId,
      },
      {
        from_id: successors[0]!,
        kind: "merge",
        source_revision: first.revision + 1,
        to_id: clusterId,
        workspace_id: workspaceId,
      },
    ]);
    const second = await getCluster(
      db,
      workspaceId,
      ancestor,
      first.nextSuccessorCursor,
    );
    expect(second.successorTotal).toBe(26);
    expect(second.successors).toHaveLength(2);
    expect(second.nextSuccessorCursor).toBeUndefined();
    expect(
      new Set([...first.successors, ...second.successors].map((s) => s.id))
        .size,
    ).toBe(26);
  },
  30000,
);
integration(
  "Explore reads retain response and query-count budgets",
  async () => {
    for (const read of [
      () => listClusters(db, workspaceId, { limit: 12 }),
      () => getClusterMap(db, workspaceId, clusterId),
      () =>
        listClusterMembers(db, workspaceId, {
          clusterId,
          limit: 10,
          role: "primary",
        }),
    ]) {
      queries.length = 0;
      const started = performance.now();
      const response = await read();
      expect(queries.length).toBeLessThanOrEqual(20);
      expect(Buffer.byteLength(JSON.stringify(response))).toBeLessThan(
        128 * 1024,
      );
      expect(performance.now() - started).toBeLessThan(5000);
    }
  },
  30000,
);

integration(
  "document deletion clears memberships and authored evidence on refresh",
  async () => {
    await db.transaction(async (tx) => {
      await tx
        .delete(Document)
        .where(and(eq(Document.user_id, owner), eq(Document.id, ids[1]!)));
      await markExploreDirty(tx, workspaceId);
    });
    await refreshExploreSnapshot(workspaceId);
    const threads = await listClusters(db, workspaceId, { limit: 12 });
    expect(threads.items).toEqual([]);
    expect((await getCluster(db, workspaceId, clusterId)).summary).toBeNull();
    expect(
      await db
        .select()
        .from(ExploreClusterSnapshot)
        .where(
          and(
            eq(ExploreClusterSnapshot.workspace_id, workspaceId),
            eq(ExploreClusterSnapshot.snapshot_id, threads.snapshotId!),
          ),
        ),
    ).toEqual([]);
  },
  30000,
);
