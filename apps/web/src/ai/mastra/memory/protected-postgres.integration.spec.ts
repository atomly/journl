import { randomUUID } from "node:crypto";
import { Memory } from "@mastra/memory";
import { PostgresStore } from "@mastra/pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";
import {
  ProtectedPostgresStore,
  protectChatTables,
} from "./protected-postgres";

const { client, url } = createPostgresFixture({});
const stores: PostgresStore[] = [];

/** A role with the access that Supabase gives to its public API. */
const PUBLIC_ROLE = `public_api_${randomUUID().replaceAll("-", "")}`;

beforeAll(async () => {
  await client.unsafe(`
    CREATE ROLE ${PUBLIC_ROLE};
    GRANT USAGE ON SCHEMA public TO ${PUBLIC_ROLE};
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT ON TABLES TO ${PUBLIC_ROLE};
  `);
});

afterAll(async () => {
  await Promise.all(stores.map((store) => store.close()));
  await client.unsafe(`DROP OWNED BY ${PUBLIC_ROLE}; DROP ROLE ${PUBLIC_ROLE}`);
});

async function saveThread(store: PostgresStore) {
  stores.push(store);
  const memory = new Memory({
    options: { semanticRecall: false },
    storage: store,
  });
  const threadId = randomUUID();
  await memory.createThread({ resourceId: "reader", threadId });
  return async () => (await memory.getThreadById({ threadId }))?.id;
}

/** Count the threads that the public API can read. */
async function publicThreads() {
  return client.begin(async (transaction) => {
    await transaction.unsafe(`SET LOCAL ROLE ${PUBLIC_ROLE}`);
    const threads = await transaction`SELECT id FROM public.mastra_threads`;
    return threads.length;
  });
}

async function unprotectedTables() {
  const tables = await client`
    SELECT relname FROM pg_class
    WHERE relnamespace = 'public'::regnamespace
      AND relkind IN ('r', 'p') AND NOT relrowsecurity`;
  return tables.map((table) => table.relname);
}

test("chats saved before and after the update are private, and the app can still read them", async () => {
  const config = { connectionString: url, id: "chats" };
  const readOld = await saveThread(new PostgresStore(config));
  // This is the problem: Mastra leaves its tables open.
  expect(await publicThreads()).toBe(1);

  const readNew = await saveThread(new ProtectedPostgresStore(config));
  expect(await publicThreads()).toBe(0);
  expect(await unprotectedTables()).toEqual([]);
  expect(await readOld()).toBeTruthy();
  expect(await readNew()).toBeTruthy();
});

test("a table that appears later is protected too, also when servers start together", async () => {
  await client.unsafe(`
    CREATE TABLE mastra_added_later (id text);
    CREATE TABLE memory_messages_384 (id text);
    CREATE TABLE unrelated (id text);
  `);
  const [store] = stores;
  if (!store) throw new Error("Missing store");
  await Promise.all(
    Array.from({ length: 4 }, () => protectChatTables(store.pool)),
  );
  expect(await unprotectedTables()).toEqual(["unrelated"]);
});
