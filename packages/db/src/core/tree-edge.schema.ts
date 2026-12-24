import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  snakeCase,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-orm/zod";
import { user } from "../auth/user.schema.ts";
import { TreeNode } from "./tree-node.schema.ts";
import { workspaceKey } from "./workspace.schema.ts";

export const TreeEdge = snakeCase.table.withRLS(
  "tree_edge",
  (t) => ({
    id: t.uuid().notNull().primaryKey().defaultRandom(),
    workspace_id: workspaceKey(),
    user_id: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    node_id: t
      .uuid()
      .notNull()
      .references(() => TreeNode.id, { onDelete: "cascade" }),
    parent_node_id: t
      .uuid()
      .references(() => TreeNode.id, { onDelete: "cascade" }),
    prev_edge_id: t.uuid(),
    next_edge_id: t.uuid(),
    created_at: t
      .timestamp({ mode: "string", withTimezone: true })
      .defaultNow()
      .notNull(),
    updated_at: t
      .timestamp({ mode: "string", withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdateFn(() => sql`now()`),
  }),
  (t) => [
    /**
     * We have to write self-references in here, otherwise drizzle runs into TypeScript errors.
     * @see {@link https://github.com/drizzle-team/drizzle-orm/issues/4308 | [BUG]: Self referencing Foreign Key causes any type}
     */
    foreignKey({
      columns: [t.prev_edge_id],
      foreignColumns: [t.id],
    }).onDelete("set null"),
    foreignKey({
      columns: [t.next_edge_id],
      foreignColumns: [t.id],
    }).onDelete("set null"),
    uniqueIndex("tree_edge_workspace_node_unique_idx").on(
      t.workspace_id,
      t.node_id,
    ),
    index("tree_edge_workspace_parent_idx").on(
      t.workspace_id,
      t.parent_node_id,
    ),
    uniqueIndex("tree_edge_workspace_parent_prev_unique_idx")
      .on(t.workspace_id, t.parent_node_id, t.prev_edge_id)
      .where(sql`${t.prev_edge_id} is not null`),
    uniqueIndex("tree_edge_workspace_parent_next_unique_idx")
      .on(t.workspace_id, t.parent_node_id, t.next_edge_id)
      .where(sql`${t.next_edge_id} is not null`),
    check("tree_edge_not_self_prev", sql`${t.id} <> ${t.prev_edge_id}`),
    check("tree_edge_not_self_next", sql`${t.id} <> ${t.next_edge_id}`),
  ],
);

export type TreeEdge = typeof TreeEdge.$inferSelect;

export const zInsertTreeEdge = createInsertSchema(TreeEdge).omit({
  created_at: true,
  id: true,
  updated_at: true,
});

export const zTreeEdge = createSelectSchema(TreeEdge);
