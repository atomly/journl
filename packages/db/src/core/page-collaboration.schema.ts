import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "../auth/user.schema.ts";
import { Page } from "./page.schema.ts";

export const PageCollaboration = pgTable("page_collaboration", {
  page_id: uuid()
    .primaryKey()
    .references(() => Page.id, { onDelete: "cascade" }),
  revision: integer().notNull().default(0),
  // Human updates created before a destructive agent edit need a conflict check.
  agent_revision: integer().notNull().default(0),
  state: text().notNull(),
  structure_revision: integer().notNull().default(0),
}).enableRLS();

export const PageCollaborationCommit = pgTable(
  "page_collaboration_commit",
  {
    page_id: uuid()
      .notNull()
      .references(() => PageCollaboration.page_id, { onDelete: "cascade" }),
    id: uuid().notNull(),
    revision: integer().notNull(),
    inverse: jsonb(),
    agent_baseline: text(),
    previous_state: text(),
  },
  (t) => [
    primaryKey({ columns: [t.page_id, t.id] }),
    index().on(t.page_id, t.revision),
  ],
).enableRLS();

export const PageCollaborator = pgTable(
  "page_collaborator",
  {
    page_id: uuid()
      .notNull()
      .references(() => PageCollaboration.page_id, { onDelete: "cascade" }),
    user_id: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.page_id, t.user_id] })],
).enableRLS();
