import { sql } from "drizzle-orm";
import {
  boolean,
  integer,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user } from "../auth/user.schema.ts";
import { workspaceRollout } from "./workspace-rollout.ts";

export const Workspace = snakeCase.table.withRLS(
  "workspace",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    owner_id: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    icon: text().notNull(),
    is_original: boolean().notNull().default(false),
  },
  (t) => [
    uniqueIndex("workspace_original")
      .on(t.owner_id)
      .where(sql`${t.is_original}`),
  ],
);

export const WorkspaceMember = snakeCase.table.withRLS(
  "workspace_member",
  {
    user_id: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workspace_id: text()
      .notNull()
      .references(() => Workspace.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    last_used_at: timestamp({ withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.user_id, t.workspace_id] })],
);

export function workspaceKey() {
  const key = text().notNull();
  // Existing rows need a value until backfill assigns their original home.
  if (workspaceRollout.expanding) key.default("");
  else key.references(() => Workspace.id, { onDelete: "cascade" });
  return key;
}
