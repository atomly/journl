import { randomUUID } from "node:crypto";
import { Memory } from "@mastra/memory";
import { PostgresStore } from "@mastra/pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";

const mocks = vi.hoisted(() => ({ env: { POSTGRES_URL: "" } }));
vi.mock("server-only", () => ({}));
vi.mock("~/env", () => ({ env: mocks.env }));

const { client, url } = createPostgresFixture({});
mocks.env.POSTGRES_URL = url;

/** A role with the access that Supabase gives its public API. */
const PUBLIC_ROLE = `public_api_${randomUUID().replaceAll("-", "")}`;
const stores: PostgresStore[] = [];

beforeAll(async () => {
  await client.unsafe(`
    CREATE ROLE ${PUBLIC_ROLE};
    GRANT USAGE ON SCHEMA public TO ${PUBLIC_ROLE};
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT ALL ON TABLES TO ${PUBLIC_ROLE};
  `);
});

afterAll(async () => {
  await Promise.all(stores.map((store) => store.close()));
  await client.unsafe(`DROP OWNED BY ${PUBLIC_ROLE}; DROP ROLE ${PUBLIC_ROLE}`);
});

async function saveThread(store: PostgresStore) {
  stores.push(store);
  await store.init();
  const memory = new Memory({
    options: { semanticRecall: false },
    storage: store,
  });
  const threadId = randomUUID();
  await memory.createThread({ resourceId: "reader", threadId });
  return (await memory.getThreadById({ threadId }))?.id === threadId;
}

/** The tables that the public API can read. */
async function publicTables() {
  const tables = await client`
    SELECT c.relname FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p') AND n.nspname NOT LIKE 'pg\\_%'
      AND n.nspname <> 'information_schema'
      AND has_schema_privilege(${PUBLIC_ROLE}, n.oid, 'USAGE')
      AND has_table_privilege(${PUBLIC_ROLE}, c.oid, 'SELECT')`;
  return tables.map(({ relname }) => relname);
}

test("the app can read its chats and the public API can't", async () => {
  const { journlStore } = await import("./store");
  if (!(journlStore instanceof PostgresStore))
    throw new Error("Expected chat storage in PostgreSQL");
  expect(await saveThread(journlStore)).toBe(true);
  expect(await publicTables()).toEqual([]);

  // Mastra's default is the problem, and shows that this check can fail.
  await saveThread(new PostgresStore({ connectionString: url, id: "default" }));
  expect(await publicTables()).toContain("mastra_threads");
});
