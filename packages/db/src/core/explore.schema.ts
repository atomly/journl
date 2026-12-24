import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { Document } from "./document.schema.ts";
import { Workspace } from "./workspace.schema.ts";
import { workspaceRollout } from "./workspace-rollout.ts";

// Keep the existing physical key for snapshots during the workspace rollout.
const owner = () => {
  const key = text("user_id").notNull();
  if (!workspaceRollout.expanding)
    key.references(() => Workspace.id, { onDelete: "cascade" });
  return key;
};
const time = () =>
  timestamp({ mode: "string", withTimezone: true }).notNull().defaultNow();

export const ExploreState = snakeCase.table.withRLS(
  "explore_state",
  {
    workspace_id: owner().primaryKey(),
    source_revision: integer().notNull().default(0),
    published_revision: integer().notNull().default(-1),
    active_snapshot_id: uuid(),
    dirty_at: time(),
    lease_token: uuid(),
    lease_until: timestamp({ mode: "string", withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: "explore_state_snapshot_owner_fk",
      columns: [t.workspace_id, t.active_snapshot_id],
      foreignColumns: [ExploreSnapshot.workspace_id, ExploreSnapshot.id],
    }),
  ],
);

export const ExploreSnapshot = snakeCase.table.withRLS(
  "explore_snapshot",
  {
    id: uuid().notNull().primaryKey().defaultRandom(),
    workspace_id: owner(),
    source_revision: integer().notNull(),
    algorithm_version: text().notNull(),
    // Only complete calculations are persisted; failures leave the previous ready snapshot.
    status: text().$type<"ready">().notNull().default("ready"),
    created_at: time(),
    published_at: time(),
  },
  (t) => [
    check("explore_snapshot_ready", sql`${t.status} = 'ready'`),
    uniqueIndex("explore_snapshot_owner_id").on(t.workspace_id, t.id),
    uniqueIndex("explore_snapshot_revision").on(
      t.workspace_id,
      t.source_revision,
      t.algorithm_version,
    ),
  ],
);

export const ExploreCluster = snakeCase.table.withRLS(
  "explore_cluster",
  {
    id: uuid().notNull().primaryKey().defaultRandom(),
    workspace_id: owner(),
    manual_name: text(),
    retired_at: timestamp({ mode: "string", withTimezone: true }),
  },
  (t) => [uniqueIndex("explore_cluster_owner_id").on(t.workspace_id, t.id)],
);

export const ExploreClusterSnapshot = snakeCase.table.withRLS(
  "explore_cluster_snapshot",
  {
    workspace_id: owner(),
    snapshot_id: uuid().notNull(),
    cluster_id: uuid().notNull(),
    generated_name: text().notNull(),
    representatives: jsonb().$type<string[]>().notNull(),
    primary_count: integer().notNull(),
    related_count: integer().notNull(),
    source_count: integer().notNull(),
    last_activity: time(),
  },
  (t) => [
    primaryKey({ columns: [t.snapshot_id, t.cluster_id] }),
    uniqueIndex("explore_summary_owner_key").on(
      t.workspace_id,
      t.snapshot_id,
      t.cluster_id,
    ),
    foreignKey({
      columns: [t.workspace_id, t.snapshot_id],
      foreignColumns: [ExploreSnapshot.workspace_id, ExploreSnapshot.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.workspace_id, t.cluster_id],
      foreignColumns: [ExploreCluster.workspace_id, ExploreCluster.id],
    }).onDelete("cascade"),
    index("explore_summary_activity").on(
      t.workspace_id,
      t.snapshot_id,
      t.last_activity.desc(),
      t.cluster_id,
    ),
  ],
);

export const ExploreClusterMember = snakeCase.table.withRLS(
  "explore_cluster_member",
  {
    workspace_id: owner(),
    snapshot_id: uuid().notNull(),
    cluster_id: uuid().notNull(),
    document_id: uuid()
      .notNull()
      .references(() => Document.id, { onDelete: "cascade" }),
    role: text().notNull(),
    evidence_ids: jsonb().$type<string[]>().notNull().default([]),
  },
  (t) => [
    primaryKey({ columns: [t.snapshot_id, t.cluster_id, t.document_id] }),
    ...(workspaceRollout.expanding
      ? []
      : [
          foreignKey({
            columns: [t.workspace_id, t.document_id],
            foreignColumns: [Document.workspace_id, Document.id],
          }).onDelete("cascade"),
        ]),
    check("explore_member_role", sql`${t.role} in ('primary', 'related')`),
    foreignKey({
      columns: [t.workspace_id, t.snapshot_id, t.cluster_id],
      foreignColumns: [
        ExploreClusterSnapshot.workspace_id,
        ExploreClusterSnapshot.snapshot_id,
        ExploreClusterSnapshot.cluster_id,
      ],
    }).onDelete("cascade"),
    uniqueIndex("explore_primary_membership")
      .on(t.snapshot_id, t.document_id)
      .where(sql`${t.role} = 'primary'`),
    index("explore_member_document").on(
      t.workspace_id,
      t.snapshot_id,
      t.document_id,
    ),
    index("explore_member_cluster").on(
      t.workspace_id,
      t.snapshot_id,
      t.cluster_id,
      t.role,
      t.document_id,
    ),
  ],
);

export const ExploreClusterSource = snakeCase.table.withRLS(
  "explore_cluster_source",
  {
    workspace_id: owner(),
    snapshot_id: uuid().notNull(),
    cluster_id: uuid().notNull(),
    target_key: text().notNull(),
    url: text().notNull(),
    document_count: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.snapshot_id, t.cluster_id, t.target_key] }),
    foreignKey({
      columns: [t.workspace_id, t.snapshot_id, t.cluster_id],
      foreignColumns: [
        ExploreClusterSnapshot.workspace_id,
        ExploreClusterSnapshot.snapshot_id,
        ExploreClusterSnapshot.cluster_id,
      ],
    }).onDelete("cascade"),
  ],
);

export const ExploreClusterLineage = snakeCase.table.withRLS(
  "explore_cluster_lineage",
  {
    workspace_id: owner(),
    from_id: uuid().notNull(),
    to_id: uuid().notNull(),
    source_revision: integer().notNull().default(0),
    kind: text()
      .$type<"split" | "merge" | "replacement">()
      .notNull()
      .default("replacement"),
    created_at: time(),
  },
  (t) => [
    primaryKey({
      name: "explore_cluster_lineage_revision_kind_pk",
      columns: [t.from_id, t.to_id, t.source_revision, t.kind],
    }),
    index("explore_lineage_owner_from").on(t.workspace_id, t.from_id),
    check(
      "explore_lineage_kind",
      sql`${t.kind} in ('split', 'merge', 'replacement')`,
    ),
    foreignKey({
      columns: [t.workspace_id, t.from_id],
      foreignColumns: [ExploreCluster.workspace_id, ExploreCluster.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.workspace_id, t.to_id],
      foreignColumns: [ExploreCluster.workspace_id, ExploreCluster.id],
    }).onDelete("cascade"),
  ],
);

export const ExploreRefreshOutbox = snakeCase.table.withRLS(
  "explore_refresh_outbox",
  {
    workspace_id: owner().primaryKey(),
    revision: integer().notNull(),
    requested_at: time(),
    dispatched_at: timestamp({ mode: "string", withTimezone: true }),
  },
);
