import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Memory } from "@mastra/memory";
import { PostgresStore } from "@mastra/pg";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";

const mocks = vi.hoisted(() => ({ env: { POSTGRES_URL: "" } }));
vi.mock("server-only", () => ({}));
vi.mock("~/env", () => ({ env: mocks.env }));

const MOVE_CHATS = new URL(
  "../../../../../../packages/db/migrations/20261218_move_mastra_chats.sql",
  import.meta.url,
);
const OWNER = "chat_owner";
const READER = "reader";
const { client: admin, url } = createPostgresFixture({});

// The app's role owns the tables but is not a superuser, as on Supabase.
const ownerUrl = new URL(url);
ownerUrl.username = OWNER;
ownerUrl.password = OWNER;
mocks.env.POSTGRES_URL = ownerUrl.href;
const owner = postgres(ownerUrl.href, { max: 2, onnotice: () => undefined });

const stores: PostgresStore[] = [];
let moveChats: string;

beforeAll(async () => {
  moveChats = await readFile(MOVE_CHATS, "utf8");
  await admin.unsafe(`
    CREATE ROLE ${OWNER} LOGIN PASSWORD '${OWNER}';
    ALTER ROLE ${OWNER} SET synchronous_commit = off;
    DO $$ BEGIN EXECUTE format('GRANT CREATE ON DATABASE %I TO ${OWNER}', current_database()); END $$;
    ALTER SCHEMA public OWNER TO ${OWNER};
    CREATE ROLE anon;
  `);
});

beforeEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()));
  const schemas = await owner`
    SELECT nspname FROM pg_namespace
    WHERE nspname = 'public' OR nspname LIKE 'mastra%'`;
  for (const { nspname } of schemas)
    await owner`DROP SCHEMA ${owner(nspname)} CASCADE`;
  // The access that Supabase gives its public API.
  await owner.unsafe(`
    CREATE SCHEMA public;
    GRANT USAGE ON SCHEMA public TO anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon;
  `);
});

afterAll(async () => {
  await Promise.all(stores.map((store) => store.close()));
  await owner.end({ timeout: 5 });
  await admin.unsafe(`
    DROP OWNED BY ${OWNER} CASCADE;
    DROP OWNED BY anon CASCADE;
    DROP ROLE ${OWNER};
    DROP ROLE anon;
  `);
});

/** Open chat storage as a server that has just started would. */
async function openChats(version: "old" | "new") {
  let store: PostgresStore;
  if (version === "old") {
    store = new PostgresStore({
      connectionString: ownerUrl.href,
      id: randomUUID(),
    });
  } else {
    vi.resetModules();
    const { journlStore } = await import("./store");
    if (!(journlStore instanceof PostgresStore))
      throw new Error("Expected chat storage in PostgreSQL");
    store = journlStore;
  }
  stores.push(store);
  await store.init();
  return new Memory({
    options: {
      semanticRecall: false,
      workingMemory: { enabled: true, scope: "resource" },
    },
    storage: store,
  });
}

async function say(
  memory: Memory,
  threadId: string,
  text: string,
  { createdAt = new Date(), id = randomUUID() } = {},
) {
  if (!(await memory.getThreadById({ threadId })))
    await memory.createThread({ resourceId: READER, threadId, title: text });
  await memory.saveMessages({
    messages: [
      {
        content: { format: 2, parts: [{ text, type: "text" }] },
        createdAt,
        id,
        resourceId: READER,
        role: "user",
        threadId,
        type: "text",
      },
    ],
  });
}

async function read(memory: Memory, threadId: string) {
  const { messages } = await memory.recall({
    orderBy: { direction: "ASC", field: "createdAt" },
    perPage: false,
    resourceId: READER,
    threadId,
  });
  return messages.map(({ content, createdAt }) => ({
    createdAt,
    text: content.parts.map((part) => part.type === "text" && part.text).join(),
  }));
}

const remember = (memory: Memory, threadId: string, workingMemory: string) =>
  memory.updateWorkingMemory({ resourceId: READER, threadId, workingMemory });

const recallMemory = (memory: Memory, threadId: string) =>
  memory.getWorkingMemory({ resourceId: READER, threadId });

/** The Mastra tables that Supabase's public API can read. */
async function publicTables() {
  const tables = await admin`
    SELECT c.oid::regclass::text AS name FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p')
      AND (c.relname LIKE 'mastra%' OR c.relname LIKE 'memory%')
      AND has_schema_privilege('anon', n.oid, 'USAGE')
      AND has_table_privilege('anon', c.oid, 'SELECT')`;
  return tables.map(({ name }) => name);
}

test("the public API can read Mastra's default tables, but not Journl's", async () => {
  await openChats("old");
  expect(await publicTables()).toContain("mastra_threads");
  await owner`DROP TABLE public.mastra_threads, public.mastra_messages`;

  const before = await publicTables();
  const memory = await openChats("new");
  await say(memory, "root", "Private");
  expect(await read(memory, "root")).toMatchObject([{ text: "Private" }]);
  expect(await publicTables()).toEqual(before);

  // A table that a later version of Mastra adds.
  await owner`CREATE TABLE mastra.mastra_added_later (id text)`;
  expect(await publicTables()).toEqual(before);
  await expect(
    admin.begin(async (transaction) => {
      await transaction`SET LOCAL ROLE anon`;
      await transaction`SELECT * FROM mastra.mastra_threads`;
    }),
  ).rejects.toThrow("permission denied for schema mastra");
});

test("chats from before and after the deploy are both there after the move", async () => {
  const first = new Date("2026-01-02T03:04:05.678Z");
  const second = new Date("2026-01-02T03:04:06.789Z");
  const before = await openChats("old");
  await say(before, "root", "One", { createdAt: first });
  await say(before, "root", "Two", { createdAt: second });
  await say(before, "other", "Other");
  await remember(before, "root", "Prefers short answers");
  await owner`CREATE TABLE public.memory_messages (id serial)`;
  await owner`CREATE TABLE public.memory_of_an_app_table (id text)`;

  // The same person uses chat again before the move.
  const after = await openChats("new");
  await say(after, "root", "Three");
  await remember(after, "root", "Almost empty");

  await owner.unsafe(moveChats);

  expect(await read(after, "root")).toMatchObject([
    { createdAt: first, text: "One" },
    { createdAt: second, text: "Two" },
    { text: "Three" },
  ]);
  expect(await read(after, "other")).toMatchObject([{ text: "Other" }]);
  expect((await after.getThreadById({ threadId: "root" }))?.title).toBe("One");
  expect(await recallMemory(after, "root")).toBe("Prefers short answers");
  expect(await publicTables()).toEqual(["memory_of_an_app_table"]);

  // Mastra starts on the moved data, and running the script again is harmless.
  const restarted = await openChats("new");
  await owner.unsafe(moveChats);
  expect(await read(restarted, "root")).toHaveLength(3);

  // Opening the old tables to the API by mistake would still show nothing.
  const [parked] = await owner`
    SELECT nspname FROM pg_namespace WHERE nspname LIKE 'mastra\\_old\\_%'`;
  await owner`GRANT USAGE ON SCHEMA ${owner(parked?.nspname)} TO anon`;
  expect(await publicTables()).toEqual(["memory_of_an_app_table"]);
});

test("a second run collects chats from an old server without replacing history", async () => {
  const before = await openChats("old");
  await say(before, "root", "Original");
  const after = await openChats("new");
  await owner.unsafe(moveChats);
  await remember(after, "root", "Prefers short answers");

  // A server with the old version starts and creates its tables again.
  const stray = await openChats("old");
  await say(stray, "root", "Stray");
  await remember(stray, "root", "Almost empty");
  // Parked schemas are named by the second.
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  await owner.unsafe(moveChats);

  expect(await read(after, "root")).toMatchObject([
    { text: "Original" },
    { text: "Stray" },
  ]);
  expect((await after.getThreadById({ threadId: "root" }))?.title).toBe(
    "Original",
  );
  expect(await recallMemory(after, "root")).toBe("Prefers short answers");
  expect(await publicTables()).toEqual([]);
});

test("a message in both places keeps its newer version", async () => {
  const id = randomUUID();
  await say(await openChats("old"), "root", "Started", { id });
  const after = await openChats("new");
  await say(after, "root", "Finished", { id });
  await owner.unsafe(moveChats);
  expect(await read(after, "root")).toMatchObject([{ text: "Finished" }]);
});

test("memory saved after the deploy stays if there was none before", async () => {
  const before = await openChats("old");
  await say(before, "root", "Hello");
  await owner`
    INSERT INTO public.mastra_resources (id, "createdAt", "updatedAt")
    VALUES (${READER}, '2026-01-01', '2026-01-01')`;
  const after = await openChats("new");
  await say(after, "root", "Hello again");
  await remember(after, "root", "New memory");
  await owner.unsafe(moveChats);
  expect(await recallMemory(after, "root")).toBe("New memory");
});

test("the move changes nothing while a chat is being saved", async () => {
  const before = await openChats("old");
  await say(before, "root", "Saved");
  const after = await openChats("new");
  const tables = await publicTables();

  await admin.begin(async (saving) => {
    // Mastra writes the messages of a chat first, and then its thread.
    await saving`UPDATE public.mastra_messages SET role = role`;
    await expect(owner.unsafe(moveChats)).rejects.toThrow("lock timeout");
    await saving`UPDATE public.mastra_threads SET title = 'Still saved'`;
  });
  expect(await publicTables()).toEqual(tables);
  expect(await after.getThreadById({ threadId: "root" })).toBeNull();

  await owner.unsafe(moveChats);
  expect((await after.getThreadById({ threadId: "root" }))?.title).toBe(
    "Still saved",
  );
});

test("the move waits for the app to create its new tables", async () => {
  await openChats("old");
  await expect(owner.unsafe(moveChats)).rejects.toThrow(
    "Deploy the app and open a chat first",
  );
  expect(await publicTables()).toContain("mastra_threads");
});
