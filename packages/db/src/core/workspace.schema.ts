import {
  integer,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "../auth/user.schema.ts";

export const Workspace = snakeCase.table.withRLS("workspace", {
  id: uuid().notNull().primaryKey().defaultRandom(),
  owner_id: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text().notNull(),
  icon: text().notNull(),
});

export const WorkspaceMember = snakeCase.table.withRLS(
  "workspace_member",
  {
    user_id: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workspace_id: workspaceKey(),
    position: integer().notNull(),
    last_used_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.user_id, t.workspace_id] })],
);

/** The workspace that a row belongs to. */
export function workspaceKey() {
  return uuid()
    .notNull()
    .references(() => Workspace.id, { onDelete: "cascade" });
}
