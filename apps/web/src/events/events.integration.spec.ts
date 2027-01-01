import { randomUUID } from "node:crypto";
import { eq } from "@acme/db";
import { broker } from "@acme/db/broker";
import type * as DatabaseClient from "@acme/db/client";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import type { StreamMessage } from "@acme/events/server";
import {
  afterAll,
  afterEach,
  beforeEach,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest";
import { documentProtocol } from "~/documents/protocol";
import { saveBlocks } from "~/model/blocks";
import { createPostgresFixture } from "~/testing/postgres";
import { eventsRouter } from "~/trpc/procedures/events";
import { journalRouter } from "~/trpc/procedures/journal";
import { pagesRouter } from "~/trpc/procedures/pages";
import { treeRouter } from "~/trpc/procedures/tree";
import { workspaceRouter } from "~/trpc/procedures/workspace";
import { createTRPCRouter, type TRPCContext } from "~/trpc/trpc";
import { events } from "./server";

const mocks = vi.hoisted(() => ({
  database: {} as { db: unknown; url: string },
  /** They would try to connect again once the database is gone. */
  stops: [] as (() => void)[],
}));
vi.mock("server-only", () => ({}));
vi.mock("~/env", () => ({
  env: {
    AUTH_TRUSTED_ORIGINS: "https://journl.example",
    PUBLIC_WEB_URL: "https://journl.example",
  },
}));
vi.mock("~/workflows/document-embedding", () => ({
  startDocumentEmbedding: vi.fn(),
}));
vi.mock("~/explore/dispatch", () => ({ dispatchExploreRefresh: vi.fn() }));
// Point the application's own database client at this suite's database.
vi.mock("@acme/db/client", () => ({
  get db() {
    return mocks.database.db;
  },
  listen(...args: Parameters<typeof DatabaseClient.listen>) {
    vi.stubEnv("POSTGRES_URL", mocks.database.url);
    vi.stubEnv("POSTGRES_LISTEN_URL", mocks.database.url);
    vi.stubEnv("POSTGRES_SSL_MODE", "disable");
    void vi
      .importActual<typeof DatabaseClient>("@acme/db/client")
      .then((client) => mocks.stops.push(client.listen(...args)));
  },
}));

const { db, client, url } = createPostgresFixture(schema);
mocks.database = { db, url };
afterAll(() => {
  for (const stop of mocks.stops) stop();
});

const router = createTRPCRouter({
  events: eventsRouter,
  journal: journalRouter,
  pages: pagesRouter,
  tree: treeRouter,
  workspace: workspaceRouter,
});
const homes = { pat: randomUUID(), sam: randomUUID() };
type Account = keyof typeof homes;
const date = "2026-10-01";

beforeEach(async () => {
  await client.unsafe('TRUNCATE "user" CASCADE');
  await db.insert(schema.user).values(
    ["sam", "pat"].map((id) => ({
      email: `${id}@example.invalid`,
      id,
      name: id,
    })),
  );
  for (const owner_id of ["sam", "pat"] as const)
    await createWorkspace(db, {
      icon: "House",
      id: homes[owner_id],
      name: "Personal",
      owner_id,
    });
});
afterEach(() => vi.unstubAllEnvs());

function callerOf(
  account: Account,
  {
    database = db,
    session = () => ({ user: { id: account } }),
    signal,
    workspaceId = homes[account],
  }: {
    database?: unknown;
    session?: () => unknown;
    signal?: AbortSignal;
    workspaceId?: string;
  } = {},
) {
  const context = {
    afterResponse: (task: () => Promise<unknown>) => void task(),
    authApi: { getSession: async () => session() },
    db: database,
    headers: new Headers(),
    session: { user: { id: account } },
    workspaceId,
  } as unknown as TRPCContext;
  return router.createCaller(context, { signal });
}
const sam = callerOf("sam");

/** Open Journl in a tab, and collect what it hears. */
const openTab = (account: Account, session?: () => unknown) =>
  collect((signal) => callerOf(account, { session, signal }).events.follow());

/** Collect what these workspaces hear. */
const openStream = (workspaces: string[]) =>
  collect(async (signal) =>
    events.stream({ signal, topics: async () => workspaces }),
  );

async function collect(
  open: (signal: AbortSignal) => Promise<AsyncIterable<StreamMessage>>,
) {
  const closed = new AbortController();
  const stream = await open(closed.signal);
  const received: StreamMessage[] = [];
  const ended = (async () => {
    for await (const message of stream) received.push(message);
  })();
  onTestFinished(async () => {
    closed.abort();
    await ended;
  });
  await expect.poll(() => received[0]).toEqual({ type: "ready" });
  return {
    ended,
    heard: () =>
      received.flatMap((message) =>
        message.type === "event" ? [[message.name, message.data]] : [],
      ),
  };
}

const createPage = (title: string, caller = sam) =>
  caller.tree.createPage({ destination: { parent_node_id: null }, title });

type Page = Awaited<ReturnType<typeof createPage>>["page"];
const rename = (
  { document_id, title: replaces }: Page,
  title: string,
  {
    account = "sam",
    database = db,
  }: { account?: Account; database?: unknown } = {},
) =>
  callerOf(account, { database }).pages.updateTitle({
    account,
    documentId: document_id,
    id: randomUUID(),
    protocol: documentProtocol,
    replaces,
    title,
  });

/** Write something on a day of Sam. */
async function writeDay() {
  const { document } = await sam.journal.getByDate({ date });
  if (!document) throw new Error("Missing day");
  const { documentId } = document;
  const row = await db.query.Document.findFirst({ where: { id: documentId } });
  if (!row) throw new Error("Missing document");
  await db.transaction((tx) =>
    saveBlocks(tx, row, [
      {
        args: {
          data: {
            content: [{ text: "Bought soil", type: "text" }],
            props: {},
            type: "paragraph",
          },
          id: randomUUID(),
          parent_id: null,
        },
        type: "block_upsert",
      },
    ]),
  );
  return documentId;
}

test("every tab of the members hears a rename, and nobody else", async () => {
  const { page } = await createPage("Garden");
  const { page: foreign } = await createPage("Shelf", callerOf("pat"));
  const tabs = await Promise.all([openTab("sam"), openTab("sam")]);
  const theirs = await openTab("pat");

  await rename(page, "Small balcony garden");
  // Messages arrive in order, so theirs would have come first.
  await rename(foreign, "Bookcase", { account: "pat" });
  const renamed = ["page.renamed", { documentId: page.document_id }];
  for (const { heard } of tabs) await expect.poll(heard).toEqual([renamed]);
  await expect
    .poll(theirs.heard)
    .toEqual([["page.renamed", { documentId: foreign.document_id }]]);
});

test("nobody hears of a rename that is rolled back", async () => {
  const { page } = await createPage("Garden");
  const { heard } = await openTab("sam");
  const failing = {
    transaction: (run: (tx: unknown) => Promise<unknown>) =>
      db.transaction(async (tx) => {
        await run(tx);
        throw new Error("The connection broke");
      }),
  };
  await expect(
    rename(page, "Never saved", { database: failing }),
  ).rejects.toThrow("The connection broke");
  const { page: other } = await createPage("Shelf");
  await rename(other, "Bookcase");
  await expect
    .poll(heard)
    .toEqual([["page.renamed", { documentId: other.document_id }]]);
});

test("the workspace hears that a journal entry became a page", async () => {
  const documentId = await writeDay();
  expect(await sam.pages.getTitle({ documentId })).toBeNull();
  const { heard } = await openTab("sam");
  await sam.journal.convertToPage({ date, documentId, title: "Garden" });
  await expect.poll(heard).toEqual([["entry.became-page", { documentId }]]);
  expect(await sam.pages.getTitle({ documentId })).toMatchObject({
    title: "Garden",
  });
});

test("both workspaces hear that a document moved between them", async () => {
  const { page, node_id } = await createPage("Garden");
  const work = await sam.workspace.create({ icon: "House", name: "Work" });
  const tabs = await Promise.all([
    openStream([homes.sam]),
    openStream([work.id]),
    openStream([homes.pat]),
  ]);
  await sam.workspace.move({ nodeId: node_id, workspaceId: work.id });
  await rename(page, "Balcony garden");
  const documentId = page.document_id;
  const moved = ["document.moved", { documentId }];
  const renamed = ["page.renamed", { documentId }];
  await expect
    .poll(() => tabs.map(({ heard }) => heard()))
    .toEqual([[moved], [moved, renamed], []]);
});

test("someone who leaves a workspace hears nothing more from it", async () => {
  const { page: home } = await createPage("Shelf");
  const work = await sam.workspace.create({ icon: "House", name: "Work" });
  const { page } = await createPage(
    "Garden",
    callerOf("sam", { workspaceId: work.id }),
  );
  const { heard } = await openTab("sam");
  await rename(page, "Balcony garden");
  await expect.poll(heard).toHaveLength(1);

  await db
    .delete(schema.WorkspaceMember)
    .where(eq(schema.WorkspaceMember.workspace_id, work.id));
  await rename({ ...page, title: "Balcony garden" }, "Roof garden");
  await rename(home, "Bookcase");
  await expect.poll(heard).toHaveLength(2);
  expect(heard()[1]).toEqual([
    "page.renamed",
    { documentId: home.document_id },
  ]);
});

test.each([
  ["signed out", null],
  ["signed in as someone else", { user: { id: "pat" } }],
])("a tab that is %s hears nothing more", async (_, next) => {
  const { page } = await createPage("Garden");
  let session: unknown = { user: { id: "sam" } };
  const { ended, heard } = await openTab("sam", () => session);
  session = next;
  await rename(page, "Balcony garden");
  await ended;
  expect(heard()).toEqual([]);
});

/** End the connection that brings the messages, like a restart does. */
const cutConnection = () => client`
  select pg_terminate_backend(pid) from pg_stat_activity
  where datname = current_database()
    and application_name = 'journl_notifications'
`;

test("the broker connects again by itself, and says so", async () => {
  const onConnect = vi.fn();
  const received: string[] = [];
  await broker.subscribe({
    onConnect,
    onMessage: (message) => received.push(message),
  });
  await expect.poll(() => onConnect.mock.calls.length).toBe(1);
  await cutConnection();
  await expect.poll(() => onConnect.mock.calls.length).toBe(2);
  await broker.publish("after the cut", db);
  await expect.poll(() => received).toEqual(["after the cut"]);
});

test("a lost database connection ends the stream, and the next one works", async () => {
  const { page } = await createPage("Garden");
  const { ended } = await openTab("sam");
  await cutConnection();
  await ended;
  const { heard } = await openTab("sam");
  await rename(page, "Balcony garden");
  await expect.poll(heard).toHaveLength(1);
});
