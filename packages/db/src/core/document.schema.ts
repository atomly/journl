import { sql } from "drizzle-orm";
import { snakeCase, text, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-orm/zod";
import { user } from "../auth/user.schema.ts";
import { workspaceKey } from "./workspace.schema.ts";

export const Document = snakeCase.table.withRLS(
  "document",
  (t) => ({
    id: t.uuid().notNull().primaryKey().defaultRandom(),
    workspace_id: workspaceKey(),
    user_id: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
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
    uniqueIndex("document_owner_id").on(t.user_id, t.id),
    uniqueIndex("document_workspace_id").on(t.workspace_id, t.id),
  ],
);

export type Document = typeof Document.$inferSelect;

export const zInsertDocument = createInsertSchema(Document).pick({
  user_id: true,
  workspace_id: true,
});

export const zDocument = createSelectSchema(Document);
