import { randomUUID } from "node:crypto";
import { firstBlockId } from "@acme/better-editor/collaboration/document-snapshot";
import type { DocumentSnapshot } from "@acme/better-editor/collaboration/document-transport";
import {
  type MadeEdit,
  readEdit,
} from "@acme/better-editor/collaboration/save-edit";
import { readSaved, type Saved } from "@acme/better-editor/collaboration/wire";
import { markEdit } from "@acme/better-editor/engine/check-write";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import { eq } from "@acme/db";
import { broker } from "@acme/db/broker";
import type * as DatabaseClient from "@acme/db/client";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import type { DocumentOperation } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { emptyDocument } from "@acme/document/empty-document";
import { initTRPC } from "@trpc/server";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { createDocument, readSavedCopy } from "~/model/document";
import { editorRequests, knownOf } from "~/testing/editor-requests";
import { createPostgresFixture } from "~/testing/postgres";
import { expectRowsToMatchValues } from "~/testing/rows-match-values";
import { storedBlocks } from "~/testing/stored-blocks";
import { journalRouter } from "~/trpc/procedures/journal";
import { pagesRouter } from "~/trpc/procedures/pages";
import type { TRPCContext } from "~/trpc/trpc";
import { editorServer, RunSavedError } from "./editor-server";

const mocks = vi.hoisted(() => ({
  database: {} as { db: unknown; url: string },
  startEmbedding: vi.fn(),
  /** They would try to connect again once the database is gone. */
  stops: [] as (() => void)[],
}));
vi.mock("~/env", () => ({ env: { PUBLIC_WEB_URL: "https://journl.example" } }));
vi.mock("~/workflows/document-embedding", () => ({
  startDocumentEmbedding: mocks.startEmbedding,
}));
vi.mock("~/explore/dispatch", () => ({ dispatchExploreRefresh: vi.fn() }));
vi.mock("~/trpc/trpc", async () => {
  const { initTRPC } = await import("@trpc/server");
  const t = initTRPC.context<TRPCContext>().create();
  return {
    authenticatedProcedure: t.procedure,
    usageGuard: t.middleware(({ next }) => next()),
    workspaceProcedure: t.procedure,
  };
});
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

const { db, client, url } = createPostgresFixture(
  Object.fromEntries(
    Object.entries(schema).filter(
      ([name]) =>
        name.startsWith("Explore") ||
        [
          "user",
          "Document",
          "DocumentCollaboration",
          "DocumentCommit",
          "DocumentEmbeddingOutbox",
          "Page",
          "Folder",
          "TreeNode",
          "TreeEdge",
          "JournalEntry",
          "JournalReservation",
          "BlockNode",
          "BlockEdge",
          "BlockSearchText",
          "DocumentReference",
        ].includes(name),
    ),
  ),
);
mocks.database = { db, url };
afterAll(() => {
  for (const stop of mocks.stops) stop();
});

const owner = "owner";
const stranger = "stranger";
/** The workspace that each account starts with. */
const workspaces = {
  owner: crypto.randomUUID(),
  stranger: crypto.randomUUID(),
};
const date = "2026-10-01";
const t = initTRPC.context<TRPCContext>().create();
const router = t.router({
  journal: t.router(journalRouter),
  pages: t.router(pagesRouter),
});
let afterResponse: Promise<unknown>[] = [];
const whoIs = (userId: string) => ({
  afterResponse(task: () => Promise<unknown>) {
    afterResponse.push(task());
  },
  userId,
});
/** What the tabs of the owner ask. */
const tab = editorRequests(owner, whoIs(owner));
/** Write on the server, like the assistant. */
const openEditor = (documentId: string) =>
  editorServer.open(documentId, whoIs(owner));
const contextFor = (userId: keyof typeof workspaces) =>
  ({
    db,
    session: { user: { id: userId } },
    workspaceId: workspaces[userId],
  }) as unknown as TRPCContext;
const caller = router.createCaller(contextFor(owner));

beforeEach(async () => {
  afterResponse = [];
  mocks.startEmbedding.mockReset();
  await client.unsafe('TRUNCATE "user" CASCADE');
  await db.insert(schema.user).values(
    [owner, stranger].map((id) => ({
      email: `${id}@example.invalid`,
      id,
      name: id,
    })),
  );
  for (const owner_id of [owner, stranger] as const)
    await createWorkspace(db, {
      icon: "House",
      id: workspaces[owner_id],
      name: "Personal",
      owner_id,
    });
});
afterEach(async () => {
  await Promise.all(afterResponse);
  await expectRowsToMatchValues(db);
  vi.unstubAllEnvs();
});

const bytes = (value: string) => Buffer.from(value, "base64");
const rewrite = (id: string, content: string): DocumentOperation => ({
  data: { content, type: "paragraph" },
  id,
  type: "update",
});

/** A saved page with three paragraphs, opened for editing. */
async function openPage() {
  const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
  const document = await db.transaction((tx) =>
    createDocument(tx, { userId: owner, workspaceId: workspaces[owner] }, [
      {
        content: [{ styles: {}, text: "First", type: "text" }],
        id: first,
        type: "paragraph",
      },
      {
        content: [{ styles: {}, text: "Second", type: "text" }],
        id: second,
        type: "paragraph",
      },
      {
        content: [{ styles: {}, text: "Third", type: "text" }],
        id: third,
        type: "paragraph",
      },
    ]),
  );
  const [page] = await db
    .insert(schema.Page)
    .values({
      document_id: document.id,
      title: "Page",
      user_id: owner,
      workspace_id: workspaces[owner],
    })
    .returning();
  if (!page) throw new Error("Missing page");
  const opened = await reopen(document.id);
  return { documentId: document.id, first, opened, page, second, third };
}

/** One edit to `opened`, as a browser tab keeps it until it is saved. */
function editOf(
  opened: DocumentSnapshot,
  operations: DocumentOperation[],
): MadeEdit {
  const base = bytes(opened.state);
  const tab = openReplica({ definition: journlDocument, update: base });
  const update = tab.edit(operations);
  tab.destroy();
  if (!update) throw new Error("Missing local edit");
  return { base, update: markEdit(update) };
}

/** The first request of a tab that shows `opened`. */
const writeFrom = (
  opened: DocumentSnapshot,
  operations: DocumentOperation[],
) => ({
  documentId: opened.documentId,
  known: knownOf(opened.state),
  update: Buffer.from(editOf(opened, operations).update).toString("base64"),
});

/** Save an edit the way a browser tab that shows `opened` would. */
const commitFrom = (
  opened: DocumentSnapshot,
  operations: DocumentOperation[],
) => tab.saveEdit(opened.documentId, editOf(opened, operations));

/** What someone gets who opens the document now. */
async function reopen(documentId: string): Promise<DocumentSnapshot> {
  const saved = await readSavedCopy(db, documentId);
  if (!saved) throw new Error("The note has no value");
  return saved;
}

/** What someone gets who opens the journal on the test's date. */
async function openDate(as = caller) {
  const row = await as.journal.getByDate({ date });
  if (!row.document) throw new Error("Missing document");
  return { ...row, document: row.document };
}

test.each([
  ["heading", "structure first"],
  ["heading", "text first"],
  ["move", "structure first"],
  ["move", "text first"],
] as const)(
  "a %s and typing in another block both survive (%s)",
  async (kind, order) => {
    const { first, opened, page, second, third } = await openPage();
    const structure: DocumentOperation =
      kind === "heading"
        ? {
            data: { content: "First", props: { level: 2 }, type: "heading" },
            id: first,
            type: "update",
          }
        : { afterId: second, id: first, parentId: null, type: "move" };
    const typing = rewrite(third, "Typed");
    for (const operation of order === "structure first"
      ? [structure, typing]
      : [typing, structure])
      await commitFrom(opened, [operation]);

    const saved = await storedBlocks(db, page.document_id);
    expect(saved.map((block) => block.id)).toEqual(
      kind === "move" ? [second, first, third] : [first, second, third],
    );
    expect(saved.find((block) => block.id === first)?.type).toBe(
      kind === "move" ? "paragraph" : "heading",
    );
    expect(saved.find((block) => block.id === third)).toMatchObject({
      content: [{ text: "Typed" }],
    });
  },
);

test.each(["move first", "text first"] as const)(
  "moving a block and typing in it both survive and reach every tab (%s)",
  async (order) => {
    const { first, opened, page, second, third } = await openPage();
    const move: DocumentOperation = {
      afterId: second,
      id: first,
      parentId: null,
      type: "move",
    };
    const typing = rewrite(first, "Typed while moving");
    const [one, two] = order === "move first" ? [move, typing] : [typing, move];
    // The first edit is saved as it was made. The other one is repeated.
    expect(await commitFrom(opened, [one])).toMatchObject({ isExact: true });
    expect(await commitFrom(opened, [two])).toMatchObject({ isExact: false });

    const expected = [
      { id: second },
      { content: [{ text: "Typed while moving" }], id: first },
      { id: third },
    ];
    expect(await storedBlocks(db, page.document_id)).toMatchObject(expected);
    const reader = openReplica({
      definition: journlDocument,
      update: bytes(opened.state),
    });
    try {
      const missing = await tab.read(opened.documentId, opened.state);
      expect(missing.revision).toBe(opened.revision + 2);
      if (!missing.update) throw new Error("Missing update");
      reader.applyUpdate(bytes(missing.update));
      expect(reader.blocks()).toMatchObject(expected);
    } finally {
      reader.destroy();
    }
  },
);

test("repeating a save returns the first result without saving it twice", async () => {
  const { documentId, first, opened } = await openPage();
  const write = writeFrom(opened, [rewrite(first, "Once")]);
  const { latest: receipt } = await tab.save(write);
  const { latest: repeated } = await tab.save(write);
  expect(repeated.revision).toBe(receipt.revision);
  expect((await reopen(documentId)).revision).toBe(1);
});

test("an agent and a person editing different blocks both keep their work", async () => {
  const { documentId, first, opened, page, third } = await openPage();
  const run = { id: randomUUID(), signal: new AbortController().signal };
  const openRun = () => editorServer.open(documentId, { run, userId: owner });
  const agent = await openRun();
  const repeated = await openRun();
  expect(agent.getBlocks()[0]).toMatchObject({ id: first });

  // The person keeps typing while the agent writes.
  await commitFrom(opened, [rewrite(third, "Typed meanwhile")]);
  const heading = randomUUID();
  const operations: DocumentOperation[] = [
    rewrite(first, "Written by the agent"),
    {
      afterId: first,
      block: {
        content: "Agent heading",
        id: heading,
        props: { level: 2 },
        type: "heading",
      },
      parentId: null,
      type: "insert",
    },
  ];
  await agent.update(operations);
  // The run is sent again after a lost answer, and writes other blocks then.
  await expect(
    repeated.update([rewrite(first, "Written again")]),
  ).rejects.toThrow(RunSavedError);

  expect(await storedBlocks(db, page.document_id)).toMatchObject([
    { content: [{ text: "Written by the agent" }], id: first },
    { id: heading, type: "heading" },
    { content: [{ text: "Second" }] },
    { content: [{ text: "Typed meanwhile" }], id: third },
  ]);
});

test.each(["agent", "person"] as const)(
  "when a late %s removes a block that someone just typed in, the typing stays",
  async (late) => {
    const { documentId, first, opened, page, second, third } = await openPage();
    const agent = await openEditor(documentId);
    const write = {
      agent: (operations: DocumentOperation[]) => agent.update(operations),
      person: (operations: DocumentOperation[]) =>
        commitFrom(opened, operations),
    };
    await write[late === "agent" ? "person" : "agent"]([
      rewrite(first, "First, and more"),
    ]);
    await write[late]([
      { id: first, type: "remove" },
      { id: second, type: "remove" },
      rewrite(third, "Also saved"),
    ]);
    // Like Google Docs: the block's text goes, the new typing stays.
    const expected = [
      { content: [{ text: ", and more" }], id: first },
      { content: [{ text: "Also saved" }], id: third },
    ];
    expect(await storedBlocks(db, page.document_id)).toMatchObject(expected);
    expect(await storedBlocks(db, page.document_id)).toHaveLength(2);
  },
);

test("typing into a block that was just removed stays, however long it goes on", async () => {
  const { documentId, first, opened, page, second, third } = await openPage();
  const typist = openReplica({
    definition: journlDocument,
    update: bytes(opened.state),
  });
  const start = typist.stateVector();
  const type = async (text: string, resumes?: string) => {
    typist.edit([rewrite(second, text)]);
    const update = Buffer.from(typist.updateSince(start)).toString("base64");
    const edit = readEdit({ snapshot: opened, write: { resumes, update } });
    const { state } = await reopen(documentId);
    await tab.saveEdit(documentId, edit, bytes(state));
    return update;
  };
  try {
    await commitFrom(opened, [{ id: second, type: "remove" }]);
    // A closed tab left these, each one made on top of the one before.
    const one = await type("Second, on");
    const two = await type("Second, once more", one);
    await type("Second, once more, and done", two);
  } finally {
    typist.destroy();
  }
  const saved = await storedBlocks(db, page.document_id);
  expect(saved).toMatchObject([
    { id: first },
    { content: [{ text: ", once more, and done" }], id: second },
    { id: third },
  ]);
  expect(saved).toHaveLength(3);
});

test("two people changing one heading are merged letter by letter", async () => {
  const { documentId, first, opened, page } = await openPage();
  const title = (level: 2 | 3, content: string): DocumentOperation => ({
    data: { content, props: { level }, type: "heading" },
    id: first,
    type: "update",
  });
  await commitFrom(opened, [title(2, "First draft")]);
  await commitFrom(opened, [title(3, "First version")]);
  // The newer level wins. Both additions stay, the saved one first.
  const expected = {
    content: [{ text: "First draft version" }],
    id: first,
    props: { level: 3 },
  };
  expect(await storedBlocks(db, page.document_id)).toMatchObject([
    expected,
    {},
    {},
  ]);
  // Every tab ends up with the same document.
  const reopened = openReplica({
    definition: journlDocument,
    update: bytes((await reopen(documentId)).state),
  });
  try {
    expect(reopened.blocks()[0]).toMatchObject(expected);
  } finally {
    reopened.destroy();
  }
});

test("removing the last blocks from two tabs at once still leaves a document", async () => {
  const { first, opened, page, second, third } = await openPage();
  await commitFrom(opened, [
    { id: first, type: "remove" },
    { id: second, type: "remove" },
  ]);
  await commitFrom(opened, [{ id: third, type: "remove" }]);
  expect((await storedBlocks(db, page.document_id)).length).toBe(1);
});

test("a slow agent still merges after many other saves", async () => {
  const { documentId, first, opened, page, second, third } = await openPage();
  const agent = await openEditor(documentId);
  let current = opened;
  for (let index = 0; index < 40; index++) {
    await commitFrom(current, [rewrite(third, `Typing ${index}`)]);
    current = await reopen(documentId);
  }
  await agent.update([
    { afterId: second, id: first, parentId: null, type: "move" },
  ]);
  expect(
    (await storedBlocks(db, page.document_id)).map((block) => block.id),
  ).toEqual([second, first, third]);
});

test("an offline edit merges however much was saved since", async () => {
  const { documentId, first, page, second, third } = await openPage();
  const opened = await reopen(documentId);
  const late = [rewrite(first, "First, typed offline")];
  const move = { afterId: third, id: first, parentId: null } as const;
  await commitFrom(opened, [{ ...move, type: "move" }]);
  for (let index = 0; index < 40; index++)
    await commitFrom(await reopen(documentId), [
      rewrite(third, `Typing ${index}`),
    ]);

  // The server decides nothing. It tells the tab what it is missing.
  expect(await tab.save(writeFrom(opened, late))).toEqual({
    latest: { revision: 41, update: expect.any(String) },
    saved: false,
  });
  expect((await reopen(documentId)).revision).toBe(41);
  await commitFrom(opened, late);

  expect(await storedBlocks(db, page.document_id)).toMatchObject([
    { id: second },
    { content: [{ text: "Typing 39" }], id: third },
    { content: [{ text: "First, typed offline" }], id: first },
  ]);
});

test("a late edit of a very long note merges into a block that moved", async () => {
  const { documentId, first, page, second } = await openPage();
  // 1.8 million letters, close to the most that fits in one save.
  const chapter = "All work and no play. ".repeat(4000);
  const draft = await openEditor(documentId);
  await draft.update(
    Array.from({ length: 20 }, () => ({
      afterId: second,
      block: { content: chapter, id: randomUUID(), type: "paragraph" as const },
      parentId: null,
      type: "insert" as const,
    })),
  );
  const opened = await reopen(documentId);

  await commitFrom(opened, [
    { afterId: null, id: second, parentId: null, type: "move" },
  ]);
  await commitFrom(opened, [rewrite(second, "Second, typed late")]);

  const saved = await storedBlocks(db, page.document_id);
  expect(saved.slice(0, 2)).toMatchObject([
    { content: [{ text: "Second, typed late" }], id: second },
    { id: first },
  ]);
  expect(saved).toHaveLength(23);
});

test("edits that ten writers save at the same moment are all kept", async () => {
  const { documentId, first, page } = await openPage();
  const opened = await reopen(documentId);
  const ids = Array.from({ length: 10 }, () => randomUUID());

  const receipts = await Promise.all(
    ids.map((id) =>
      commitFrom(opened, [
        {
          afterId: first,
          block: { content: id, id, type: "paragraph" },
          parentId: null,
          type: "insert",
        },
      ]),
    ),
  );

  expect(receipts.map(({ revision }) => revision).sort()).toEqual(
    ids.map((_, index) => index + 1).sort(),
  );
  const blocks = await storedBlocks(db, page.document_id);
  expect(blocks.map(({ id }) => id)).toEqual(expect.arrayContaining(ids));
});

test("canceling an agent undoes everything it was about to save", async () => {
  const { documentId, first, opened, page } = await openPage();
  const before = await storedBlocks(db, page.document_id);
  const canceled = new AbortController();
  const agent = await editorServer.open(documentId, {
    run: { id: randomUUID(), signal: canceled.signal },
    userId: owner,
  });
  canceled.abort(new Error("Stopped"));

  await expect(agent.update([rewrite(first, "Unwanted")])).rejects.toThrow(
    "Stopped",
  );

  expect(await storedBlocks(db, page.document_id)).toEqual(before);
  expect(await reopen(documentId)).toEqual(opened);
});

test("clearing a document leaves one empty paragraph to type in", async () => {
  const { documentId, first, page, second, third } = await openPage();
  const agent = await openEditor(documentId);
  await agent.update(
    [first, second, third].map((id) => ({ id, type: "remove" })),
  );
  expect(await storedBlocks(db, page.document_id)).toEqual([
    expect.objectContaining({ type: "paragraph" }),
  ]);
});

test("an agent without changes saves nothing", async () => {
  const { document, ...row } = await openDate();
  const { documentId } = document;
  const agent = await openEditor(documentId);
  const blocks = agent.getBlocks();
  await agent.update([]);
  expect(agent.getBlocks()).toBe(blocks);
  expect(row).toEqual({ date });
  expect(await openDate()).toEqual({ date, document });
});

test("a document cannot be opened, read, written or followed by someone else", async () => {
  const { documentId, first, opened } = await openPage();
  const theirs = editorRequests(stranger);
  for (const attempt of [
    () => theirs.read(documentId),
    () => theirs.save(writeFrom(opened, [rewrite(first, "Theirs")])),
    () => editorServer.open(documentId, { userId: stranger }),
  ])
    await expect(attempt()).rejects.toMatchObject({ status: 404 });
  expect(await followed(stranger, [documentId])).toBe(404);
});

test("an unreadable edit is refused without changing the document", async () => {
  const { documentId, first, opened } = await openPage();
  await expect(
    tab.save({
      ...writeFrom(opened, [rewrite(first, "Unreadable")]),
      update: Buffer.from("not an update").toString("base64"),
    }),
  ).rejects.toMatchObject({ status: 422 });
  expect(await reopen(documentId)).toEqual(opened);
});

test("a note without a value is an error, and never opens empty", async () => {
  const { documentId, first, opened } = await openPage();
  await db
    .delete(schema.DocumentCollaboration)
    .where(eq(schema.DocumentCollaboration.document_id, documentId));

  for (const attempt of [
    () => tab.read(documentId),
    () => tab.save(writeFrom(opened, [rewrite(first, "Typed")])),
    () => openEditor(documentId),
  ])
    await expect(attempt()).rejects.toMatchObject({ status: 422 });
  expect(await storedBlocks(db, documentId)).toHaveLength(3);
});

test("an address that names no note gets nothing", async () => {
  await expect(tab.read("not-an-id")).rejects.toMatchObject({
    status: 404,
  });
  expect(await followed(owner, ["not-an-id"])).toBe(404);
});

test("a tab with an outdated editor is asked to reload", async () => {
  const { documentId } = await openPage();
  await expect(
    editorRequests(owner, { version: "older" }).read(documentId),
  ).rejects.toMatchObject({ status: 426 });
});

test("two tabs write the first lines of an empty date into one entry", async () => {
  const [one, two] = await Promise.all([openDate(), openDate()]);
  expect(one).toEqual(two);
  // Nothing is written yet, so it is not an entry.
  expect(one).not.toHaveProperty("document_id");
  const { documentId } = one.document;

  const insert = (content: string): DocumentOperation => ({
    afterId: null,
    block: { content, id: randomUUID(), type: "paragraph" },
    parentId: null,
    type: "insert",
  });
  await Promise.all([
    commitFrom(one.document, [insert("Left")]),
    commitFrom(two.document, [insert("Right")]),
  ]);
  const entry = await openDate();
  expect(entry).toMatchObject({
    document: { revision: 2 },
    document_id: documentId,
  });
  const blocks = await dateBlocks();
  expect(blocks).toHaveLength(3);
  for (const text of ["Left", "Right"])
    expect(blocks).toContainEqual(
      expect.objectContaining({ content: [expect.objectContaining({ text })] }),
    );
});

/** The stored block rows of the test's date. */
async function dateBlocks() {
  const [entry] = await caller.journal.getBetween({ from: date, to: date });
  return entry?.blocks;
}

test("typing on an empty date fills the paragraph it starts with", async () => {
  const { document } = await openDate();
  const { documentId } = document;
  expect(document).toEqual(emptyDocument(documentId));
  await commitFrom(document, [
    rewrite(firstBlockId(documentId), "The first line"),
  ]);
  expect(await dateBlocks()).toEqual([
    expect.objectContaining({
      content: [expect.objectContaining({ text: "The first line" })],
      id: firstBlockId(documentId),
    }),
  ]);
});

test("the feed gives today and the date asked for a document to type in, and lists only days with writing", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const { document } = await openDate();
  await commitFrom(document, [
    rewrite(firstBlockId(document.documentId), "Written"),
  ]);

  const feed = await caller.journal.getFeed({});
  expect(feed.entries.map((entry) => entry.date)).toEqual([date]);
  const mine = feed.empty.find((entry) => entry.date === today);
  expect(mine).toEqual({ date: today, document: expect.any(Object) });
  // An empty document is not writing, so its day has no mark in the calendar.
  expect(await caller.journal.getDates({ from: "2020-01-01" })).toEqual([date]);

  // Every tab agrees on the document of a day, also when they ask at once.
  const around = "2019-06-15";
  const [one, two] = await Promise.all([
    caller.journal.getFeed({ around }),
    caller.journal.getFeed({ around }),
  ]);
  expect(one.empty).toHaveLength(two.empty.length);
  expect(two.empty).toEqual(expect.arrayContaining(one.empty));
  expect(one.empty).toContainEqual(mine);
  expect(one.empty.map((entry) => entry.date)).toContain(around);
  const ids = one.empty.map((entry) => entry.document?.documentId);
  expect(ids).not.toContain(undefined);
  expect(new Set(ids).size).toBe(ids.length);
  // A day with writing is not offered as an empty one.
  const written = await caller.journal.getFeed({ around: date });
  expect(written.empty.map((entry) => entry.date)).not.toContain(date);

  const other = router.createCaller(contextFor(stranger));
  const theirs = await other.journal.getFeed({});
  expect(theirs.entries).toEqual([]);
  expect(theirs.empty.map((entry) => entry.document?.documentId)).not.toContain(
    mine?.document?.documentId,
  );
});

test("a tab that still shows a converted journal entry keeps writing to the page", async () => {
  const { document } = await openDate();
  const block = randomUUID();
  await commitFrom(document, [
    {
      afterId: null,
      block: { content: "Draft", id: block, type: "paragraph" },
      parentId: null,
      type: "insert",
    },
  ]);
  const shown = await openDate();
  const { page } = await caller.journal.convertToPage({
    date,
    documentId: document.documentId,
    title: "Moved",
  });
  await commitFrom(shown.document, [rewrite(block, "Typed after the move")]);
  expect((await storedBlocks(db, page.document_id))[0]).toMatchObject({
    content: [{ text: "Typed after the move" }],
    id: block,
  });
  const next = await openDate();
  expect(next.document_id).toBe(next.document.documentId);
  expect(next.document_id).not.toBe(document.documentId);
});

test("a copied page has the writing of the original, with its own blocks", async () => {
  const { documentId, first, opened, page, second, third } = await openPage();
  const target = await openPage();
  await commitFrom(opened, [
    { afterId: null, id: third, parentId: second, type: "move" },
    {
      data: {
        content: [
          "First ",
          {
            props: {
              blockId: target.first,
              documentId: target.documentId,
              label: "Destination",
              resolutionToken: "",
              targetKind: "document",
              url: `/pages/${target.page.id}#block=${target.first}`,
              version: 1,
            },
            type: "contentReference",
          },
        ],
        type: "paragraph",
      },
      id: first,
      type: "update",
    },
  ]);
  const { document } = await caller.pages.duplicate({ id: page.id });
  const copy = await storedBlocks(db, document.id);
  expect(copy).toMatchObject([
    { content: [{ text: "First " }, { type: "contentReference" }] },
    { children: [{ content: [{ text: "Third" }] }] },
  ]);
  const ids = copy.flatMap(({ children = [], id }) => [
    id,
    ...children.map((child) => child.id),
  ]);
  expect(ids).toHaveLength(3);
  for (const id of [first, second, third]) expect(ids).not.toContain(id);
  // The rows that search and links read come with it.
  const [references, searched] = await Promise.all([
    db
      .select()
      .from(schema.DocumentReference)
      .where(eq(schema.DocumentReference.source_document_id, document.id)),
    db
      .select()
      .from(schema.BlockSearchText)
      .where(eq(schema.BlockSearchText.document_id, document.id)),
  ]);
  expect(references).toMatchObject([
    { source_block_id: ids[0], target_document_id: target.documentId },
  ]);
  expect(searched).toHaveLength(3);
  expect(mocks.startEmbedding).toHaveBeenCalledWith({
    documentId: document.id,
  });
  // Both go on separately.
  await commitFrom(await reopen(document.id), [
    rewrite(ids[2] ?? "", "Only in the copy"),
  ]);
  expect(await storedBlocks(db, documentId)).toMatchObject([
    {},
    { children: [{ content: [{ text: "Third" }] }] },
  ]);
});

test("a burst of edits starts one embedding run", async () => {
  const { documentId, first, opened } = await openPage();
  await commitFrom(opened, [rewrite(first, "One")]);
  await Promise.all(afterResponse);
  await commitFrom(await reopen(documentId), [rewrite(first, "Two")]);
  await Promise.all(afterResponse);
  expect(mocks.startEmbedding.mock.calls).toEqual([[{ documentId }]]);

  // The queued row always points at the newest version.
  const [[queued], [document]] = await Promise.all([
    db.select().from(schema.DocumentEmbeddingOutbox),
    db.select().from(schema.Document).where(eq(schema.Document.id, documentId)),
  ]);
  expect(queued?.document_updated_at).toBe(document?.updated_at);
});

test("an embedding run that could not start is tried again on the next edit", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const { documentId, first, opened } = await openPage();
    mocks.startEmbedding.mockRejectedValueOnce(new Error("unavailable"));
    await commitFrom(opened, [rewrite(first, "One")]);
    await Promise.all(afterResponse);
    await commitFrom(await reopen(documentId), [rewrite(first, "Two")]);
    await Promise.all(afterResponse);
    expect(mocks.startEmbedding).toHaveBeenCalledTimes(2);
  } finally {
    log.mockRestore();
  }
});

/**
 * Follow documents like a browser. Returns the HTTP status if refused.
 *
 * @param isSignedIn - The stream waits for this before it sends anything new.
 */
async function followed(
  userId: string,
  documentIds: string[],
  isSignedIn: () => Promise<boolean> = async () => true,
) {
  const disconnect = new AbortController();
  const { body: stream, status } = await editorRequests(userId, {
    isSignedIn,
  }).follow(documentIds, disconnect.signal);
  if (!stream) return status;
  const received: Saved[] = [];
  const finished = (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of stream)
      for (const line of decoder.decode(chunk).split("\n")) {
        const saved = readSaved(line.replace("data: ", ""));
        if (saved) received.push(saved);
      }
  })();
  return {
    async close() {
      disconnect.abort();
      await finished;
    },
    finished,
    received,
  };
}

test("a stream starts with the current revision and carries every edit", async () => {
  const { documentId, first, opened } = await openPage();
  const follower = await followed(owner, [documentId]);
  if (typeof follower === "number") throw new Error(`Refused with ${follower}`);
  try {
    await expect.poll(() => follower.received).toHaveLength(1);
    expect(follower.received).toEqual([
      { documentId, revision: 0, type: "revision" },
    ]);

    await commitFrom(opened, [rewrite(first, "Streamed")]);
    await expect.poll(() => follower.received).toHaveLength(2);
    const edit = follower.received[1];
    if (!edit?.update) throw new Error("The edit was not streamed");
    const replica = openReplica({
      definition: journlDocument,
      update: bytes(opened.state),
    });
    try {
      replica.applyUpdate(bytes(edit.update));
      expect(replica.blocks()[0]).toMatchObject({
        content: [{ text: "Streamed" }],
      });
    } finally {
      replica.destroy();
    }
  } finally {
    await follower.close();
  }
});

/**
 * Save edits one after another while the stream of a tab is held back.
 *
 * @returns What the tab receives once the stream goes on.
 */
async function receivedAfterWaiting(texts: string[]) {
  const { documentId, first, opened } = await openPage();
  let release = (_signedIn: boolean) => {};
  let asked = 0;
  const released = new Promise<boolean>((resolve) => {
    release = resolve;
  });
  const follower = await followed(owner, [documentId], async () =>
    // Connecting asks first.
    asked++ ? released : true,
  );
  if (typeof follower === "number") throw new Error(`Refused with ${follower}`);
  // Told right after the stream, so the stream has every edit once this has.
  const announced: number[] = [];
  await broker.subscribe({
    onConnect() {},
    onMessage(message) {
      const saved = readSaved(message);
      if (saved?.documentId === documentId) announced.push(saved.revision);
    },
  });
  try {
    for (const text of texts)
      await (await openEditor(documentId)).update([rewrite(first, text)]);
    await expect.poll(() => announced.at(-1)).toBe(texts.length);
    release(true);
    await expect
      .poll(() => follower.received)
      .toContainEqual(expect.objectContaining({ revision: texts.length }));
    return {
      edits: follower.received.filter(({ revision }) => revision > 0),
      opened,
    };
  } finally {
    release(true);
    await follower.close();
  }
}

test("a tab that falls behind receives every edit, not just the last revision", async () => {
  const { edits, opened } = await receivedAfterWaiting(["One", "Two", "Three"]);
  expect(edits.map(({ revision }) => revision)).toEqual([1, 2, 3]);
  const replica = openReplica({
    definition: journlDocument,
    update: bytes(opened.state),
  });
  try {
    for (const { update } of edits) {
      if (!update) throw new Error("The edit was not streamed");
      replica.applyUpdate(bytes(update));
    }
    expect(replica.blocks()[0]).toMatchObject({ content: [{ text: "Three" }] });
  } finally {
    replica.destroy();
  }
});

test.each([
  // PostgreSQL refuses notifications of 8000 bytes or more.
  ["an edit is too large for a notification", ["x".repeat(8000)]],
  // The server must not keep an endless list for a slow follower.
  [
    "too much waits for a slow tab",
    Array.from({ length: 12 }, (_, i) => String(i % 10).repeat(5000)),
  ],
])("a tab only learns the latest revision when %s", async (_reason, texts) => {
  const { edits } = await receivedAfterWaiting(texts);
  // The first edit can be on its way before the others wait.
  const last = edits.at(-1);
  expect(edits.length).toBeLessThanOrEqual(2);
  expect(last).toEqual({
    documentId: expect.any(String),
    revision: texts.length,
    type: "revision",
  });
});

test("a lost database connection closes streams, and new ones reconnect", async () => {
  const { documentId, first, opened } = await openPage();
  const follower = await followed(owner, [documentId]);
  if (typeof follower === "number") throw new Error(`Refused with ${follower}`);
  const terminated = await client<{ terminated: boolean }[]>`
    select pg_terminate_backend(pid) as terminated
    from pg_stat_activity
    where datname = current_database()
      and application_name = 'journl_notifications'
  `;
  expect(terminated).toEqual([{ terminated: true }]);
  await follower.finished;

  const next = await followed(owner, [documentId]);
  if (typeof next === "number") throw new Error(`Refused with ${next}`);
  try {
    // Unknown or broken messages must not end the stream.
    await broker.publish("not a signal", db);
    await commitFrom(opened, [rewrite(first, "After reconnect")]);
    await expect
      .poll(() => next.received)
      .toContainEqual(
        expect.objectContaining({ revision: 1, type: "revision" }),
      );
  } finally {
    await next.close();
  }
});

test.each(["move first", "paste first"])(
  "a pasted reference follows its paragraph through a move and a lost receipt (%s)",
  async (order) => {
    const { opened, first, second, documentId, page } = await openPage();
    const target = await openPage();
    const props = {
      blockId: target.first,
      documentId: target.documentId,
      label: "Destination",
      resolutionToken: "",
      targetKind: "document" as const,
      url: `/pages/${target.page.id}#block=${target.first}`,
      version: 1 as const,
    };
    const paste: DocumentOperation = {
      data: {
        content: ["First ", { props, type: "contentReference" }],
        type: "paragraph",
      },
      id: first,
      type: "update",
    };
    const move: DocumentOperation = {
      afterId: null,
      id: first,
      parentId: second,
      type: "move",
    };
    const [early, late] =
      order === "move first"
        ? ([move, paste] as const)
        : ([paste, move] as const);
    await commitFrom(opened, [early]);
    const edit = editOf(opened, [late]);
    const { revision } = await tab.saveEdit(documentId, edit);
    expect(await tab.saveEdit(documentId, edit)).toMatchObject({ revision });
    const reopened = await reopen(documentId);
    expect(reopened.revision).toBe(opened.revision + 2);
    const replica = openReplica({
      definition: journlDocument,
      update: bytes(reopened.state),
    });
    try {
      const expected = {
        children: [
          {
            content: [{ text: "First " }, { props, type: "contentReference" }],
            id: first,
          },
        ],
        id: second,
      };
      expect(replica.blocks()[0]).toMatchObject(expected);
      expect((await storedBlocks(db, page.document_id))[0]).toMatchObject(
        expected,
      );
      const occurrences = await db
        .select()
        .from(schema.DocumentReference)
        .where(eq(schema.DocumentReference.source_block_id, first));
      expect(occurrences).toMatchObject([
        {
          target_block_id: target.first,
          target_document_id: target.documentId,
        },
      ]);
    } finally {
      replica.destroy();
    }
  },
);
