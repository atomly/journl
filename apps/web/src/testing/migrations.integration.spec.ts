import { fileURLToPath } from "node:url";
import * as schema from "@acme/db/schema";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { expect, test } from "vitest";
import { createPostgresFixture } from "./postgres";
import { createTestTables } from "./postgres-schema";

const migrated = createPostgresFixture({});
const expected = createPostgresFixture({});

/** Everything the migrations can get wrong, as comparable text. */
async function describeTables({ client }: typeof migrated) {
  const rows = await client<{ line: string }[]>`
    SELECT concat_ws(' ', table_name, column_name, udt_name, is_nullable, column_default) AS line
      FROM information_schema.columns WHERE table_schema = 'public'
    UNION ALL SELECT concat_ws(' ', conrelid::regclass, conname, pg_get_constraintdef(oid))
      FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL SELECT concat_ws(' ', relname, relrowsecurity)
      FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
    ORDER BY line`;
  return rows.map(({ line }) => line);
}

test("migrating an empty database builds the Drizzle schema", async () => {
  const migrationsFolder = fileURLToPath(
    new URL("../../../../packages/db/migrations", import.meta.url),
  );
  // The fixture always creates the enums, so start from an empty schema.
  for (const { client } of [migrated, expected])
    await client.unsafe("DROP SCHEMA public CASCADE; CREATE SCHEMA public");

  await migrate(migrated.db, { migrationsFolder });
  await expected.client`CREATE EXTENSION vector`;
  await createTestTables(expected.client, schema);

  const tables = await describeTables(migrated);
  expect(tables.length).toBeGreaterThan(0);
  expect(tables).toEqual(await describeTables(expected));

  // Running it again has nothing left to do.
  await migrate(migrated.db, { migrationsFolder });
  expect(await describeTables(migrated)).toEqual(tables);
});
