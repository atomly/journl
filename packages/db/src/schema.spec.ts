import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { expect, test } from "vitest";
import * as schema from "./schema.ts";

// Supabase lets its public role read any table in this schema without row-level
// security. The app connects as the table owner, so these rules do not affect it.
test("every table has row-level security", () => {
  const tables = Object.values(schema)
    .filter((value) => is(value, PgTable))
    .map((table) => getTableConfig(table));
  expect(tables.length).toBeGreaterThan(0);
  expect(
    tables.filter((table) => !table.enableRLS).map((table) => table.name),
  ).toEqual([]);
});
