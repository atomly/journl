import { randomUUID } from "node:crypto";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import type { DocumentSnapshot } from "@acme/better-editor/server";
import { eq } from "@acme/db";
import type * as DatabaseClient from "@acme/db/client";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import type { DocumentOperation } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { emptySnapshot } from "@acme/document/empty-snapshot";
import { initTRPC } from "@trpc/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { saveBlocks } from "~/model/blocks";
import { afterResponse } from "~/testing/after-response";
import { send, streamOf } from "~/testing/document-requests";
import { createPostgresFixture } from "~/testing/postgres";
import { storedBlocks } from "~/testing/stored-blocks";
import { journalRouter } from "~/trpc/procedures/journal";
import { pagesRouter } from "~/trpc/procedures/pages";
import type { TRPCContext } from "~/trpc/trpc";
import { documents } from "./server";
import { titleProtocol } from "./title-protocol";

const mocks = vi.hoisted(() => ({
  database: {} as { db: unknown; url: string },
  startEmbedding: vi.fn(),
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
  async listenForNotifications(
    ...args: Parameters<typeof DatabaseClient.listenForNotifications>
  ) {
    vi.stubEnv("POSTGRES_URL", mocks.database.url);
    vi.stubEnv("POSTGRES_LISTEN_URL", mocks.database.url);
    vi.stubEnv("POSTGRES_SSL_MODE", "disable");
    const client =
      await vi.importActual<typeof DatabaseClient>("@acme/db/client");
    return client.listenForNotifications(...args);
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
const contextFor = (userId: keyof typeof workspaces) =>
  ({
    db,
    session: { user: { id: userId } },
    workspaceId: workspaces[userId],
  }) as unknown as TRPCContext;
const caller = router.createCaller(contextFor(owner));

beforeEach(async () => {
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
afterEach(() => void vi.unstubAllEnvs());

const bytes = (value: string) => Buffer.from(value, "base64");
const paragraph = (id: string, text: string) => ({
  args: {
    data: { content: [{ text, type: "text" }], props: {}, type: "paragraph" },
    id,
    parent_id: null,
  },
  type: "block_upsert" as const,
});
const rewrite = (id: string, content: string): DocumentOperation => ({
  data: { content, type: "paragraph" },
  id,
  type: "update",
});

/** A saved page with three paragraphs, opened for editing. */
async function openPage() {
  const [document] = await db
    .insert(schema.Document)
    .values({ user_id: owner, workspace_id: workspaces[owner] })
    .returning();
  if (!document) throw new Error("Missing document");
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
  const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
  await db.transaction((tx) =>
    saveBlocks(tx, document, [
      paragraph(first, "First"),
      paragraph(second, "Second"),
      paragraph(third, "Third"),
      ...[
        [first, second],
        [second, third],
      ].map(([from_id, to_id]) => ({
        args: {
          from_id: from_id as string,
          to_id: to_id as string,
          type: "sibling" as const,
        },
        type: "edge_insert" as const,
      })),
    ]),
  );
  const opened = await reopen(document.id);
  return { documentId: document.id, first, opened, page, second, third };
}

/** One edit to `opened`, in the form that BetterEditor sends. */
function writeFrom(opened: DocumentSnapshot, operations: DocumentOperation[]) {
  const tab = openReplica({
    definition: journlDocument,
    update: bytes(opened.state),
  });
  const stateVector = Buffer.from(tab.stateVector()).toString("base64");
  const update = tab.edit(operations);
  tab.destroy();
  if (!update) throw new Error("Missing local edit");
  return {
    base: opened.revision,
    documentId: opened.documentId,
    id: randomUUID(),
    stateVector,
    update: Buffer.from(update).toString("base64"),
  };
}

/** Save an edit the way a browser tab that shows `opened` would. */
async function commitFrom(
  opened: DocumentSnapshot,
  operations: DocumentOperation[],
  id = randomUUID(),
) {
  const write = { ...writeFrom(opened, operations), id };
  const receipt = await send(owner, "commit", write);
  if (receipt.saved) return receipt.latest;
  const retried = await send(owner, "commit", {
    ...write,
    baseState: opened.state,
  });
  expect(retried.saved).toBe(true);
  return retried.latest;
}

/** The ID of the first block in a saved copy. */
function firstBlockOf({ state }: DocumentSnapshot) {
  const tab = openReplica({ definition: journlDocument, update: bytes(state) });
  const [block] = tab.blocks();
  tab.destroy();
  if (!block) throw new Error("Missing block");
  return block.id;
}

/** What someone gets who opens the document now. */
async function reopen(id: string): Promise<DocumentSnapshot> {
  const saved = await documents.for(owner).load(id);
  if ("damaged" in saved) throw new Error("The document is damaged");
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
    // The first edit is saved as it was sent, so the answer is empty.
    expect(await commitFrom(opened, [one])).not.toHaveProperty("update");
    expect(await commitFrom(opened, [two])).toHaveProperty("update");

    const expected = [
      { id: second },
      { content: [{ text: "Typed while moving" }], id: first },
      { id: third },
    ];
    expect(await storedBlocks(db, page.document_id)).toMatchObject(expected);
    const tab = openReplica({
      definition: journlDocument,
      update: bytes(opened.state),
    });
    try {
      const missing = await send(owner, "read", {
        documentId: opened.documentId,
        stateVector: Buffer.from(tab.stateVector()).toString("base64"),
      });
      expect(missing.revision).toBe(opened.revision + 2);
      if (!missing.update) throw new Error("Missing update");
      tab.applyUpdate(bytes(missing.update));
      expect(tab.blocks()).toMatchObject(expected);
    } finally {
      tab.destroy();
    }
  },
);

test("repeating a commit returns the first result without saving it twice", async () => {
  const { documentId, first, opened } = await openPage();
  const id = randomUUID();
  const receipt = await commitFrom(opened, [rewrite(first, "Once")], id);
  const repeated = await commitFrom(opened, [rewrite(first, "Once")], id);
  expect(repeated.revision).toBe(receipt.revision);
  expect((await reopen(documentId)).revision).toBe(1);
});

test("an agent and a person editing different blocks both keep their work", async () => {
  const { documentId, first, opened, page, third } = await openPage();
  const agent = await documents.for(owner).open(documentId);
  expect(agent.blocks[0]).toMatchObject({ id: first });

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
  const run = randomUUID();
  const receipt = await agent.save(operations, { id: run });
  expect(receipt).toEqual({ changed: true, revision: 2 });
  expect(await agent.save(operations, { id: run })).toEqual(receipt);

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
    const agent = await documents.for(owner).open(documentId);
    const write = {
      agent: (operations: DocumentOperation[]) => agent.save(operations),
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
    await send(owner, "commit", {
      base: opened.revision,
      baseState: opened.state,
      documentId,
      id: randomUUID(),
      resumes,
      stateVector: Buffer.from(start).toString("base64"),
      update,
    });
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
  const agent = await documents.for(owner).open(documentId);
  let current = opened;
  for (let index = 0; index < 40; index++) {
    await commitFrom(current, [rewrite(third, `Typing ${index}`)]);
    current = await reopen(documentId);
  }
  await agent.save([
    { afterId: second, id: first, parentId: null, type: "move" },
  ]);
  expect(
    (await storedBlocks(db, page.document_id)).map((block) => block.id),
  ).toEqual([second, first, third]);
});

test("an offline edit merges however much was saved since, once its base is sent", async () => {
  const { documentId, first, page, second, third } = await openPage();
  const mine = documents.for(owner);
  const opened = await reopen(documentId);
  const late = writeFrom(opened, [rewrite(first, "First, typed offline")]);
  const move = { afterId: third, id: first, parentId: null } as const;
  await mine.commit(writeFrom(opened, [{ ...move, type: "move" }]));
  for (let index = 0; index < 40; index++)
    await mine.commit(
      writeFrom(await reopen(documentId), [rewrite(third, `Typing ${index}`)]),
    );

  expect(await mine.commit(late)).toEqual({
    latest: { revision: 41 },
    saved: false,
  });
  const { saved } = await mine.commit({
    ...late,
    baseState: opened.state,
  });

  expect(saved).toBe(true);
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
  const draft = await documents.for(owner).open(documentId);
  await draft.save(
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
  const mine = documents.for(owner);
  const opened = await reopen(documentId);
  const ids = Array.from({ length: 10 }, () => randomUUID());

  const receipts = await Promise.all(
    ids.map((id) =>
      mine.commit(
        writeFrom(opened, [
          {
            afterId: first,
            block: { content: id, id, type: "paragraph" },
            parentId: null,
            type: "insert",
          },
        ]),
      ),
    ),
  );

  expect(receipts.map(({ latest }) => latest.revision).sort()).toEqual(
    ids.map((_, index) => index + 1).sort(),
  );
  const blocks = await storedBlocks(db, page.document_id);
  expect(blocks.map(({ id }) => id)).toEqual(expect.arrayContaining(ids));
});

test("canceling an agent undoes everything it was about to save", async () => {
  const { documentId, first, opened, page } = await openPage();
  const before = await storedBlocks(db, page.document_id);
  const agent = await documents.for(owner).open(documentId);
  const canceled = new AbortController();
  canceled.abort(new Error("Stopped"));

  await expect(
    agent.save([rewrite(first, "Unwanted")], { signal: canceled.signal }),
  ).rejects.toThrow("Stopped");

  expect(await storedBlocks(db, page.document_id)).toEqual(before);
  expect(await reopen(documentId)).toEqual(opened);
});

test("clearing a document leaves one empty paragraph to type in", async () => {
  const { documentId, first, page, second, third } = await openPage();
  const agent = await documents.for(owner).open(documentId);
  await agent.save(
    [first, second, third].map((id) => ({ id, type: "remove" })),
  );
  expect(await storedBlocks(db, page.document_id)).toEqual([
    expect.objectContaining({ type: "paragraph" }),
  ]);
});

test("an agent without changes saves nothing", async () => {
  const { document, ...row } = await openDate();
  const { documentId } = document;
  const agent = await documents.for(owner).open(documentId);
  expect(await agent.save([])).toEqual({
    changed: false,
    revision: 0,
  });
  expect(row).toEqual({ date });
  expect(await openDate()).toEqual({ date, document });
});

test("a document cannot be opened, read, written or followed by someone else", async () => {
  const { documentId, first, opened } = await openPage();
  for (const attempt of [
    () => send(stranger, "read", { documentId, stateVector: "AA==" }),
    () =>
      send(stranger, "commit", writeFrom(opened, [rewrite(first, "Theirs")])),
  ])
    await expect(attempt()).rejects.toMatchObject({ reason: "missing" });
  await expect(documents.for(stranger).open(documentId)).rejects.toMatchObject({
    reason: "missing",
  });
  expect(await followed(stranger, [documentId])).toBe(404);
});

test("an ID that no document can have is missing, and does not stop the others", async () => {
  const { documentId, first, opened } = await openPage();
  const wrong = "not-a-uuid";
  const write = writeFrom(opened, [rewrite(first, "Lost")]);
  for (const attempt of [
    () => send(owner, "read", { documentId: wrong, stateVector: "AA==" }),
    () => send(owner, "commit", { ...write, documentId: wrong }),
  ])
    await expect(attempt()).rejects.toMatchObject({ reason: "missing" });
  expect(await followed(owner, [wrong])).toBe(404);

  const tab = await followed(owner, [wrong, documentId]);
  if (typeof tab === "number") throw new Error(`Refused with ${tab}`);
  try {
    await expect.poll(() => tab.received).toHaveLength(2);
    expect(tab.received.map((event) => event.documentId)).toEqual([
      documentId,
      documentId,
    ]);
  } finally {
    await tab.close();
  }
});

test("edits typed by one account are not saved as another that signed in since", async () => {
  const { documentId, first, opened } = await openPage();
  await expect(
    send(stranger, "commit", {
      account: owner,
      ...writeFrom(opened, [rewrite(first, "Typed before")]),
    }),
  ).rejects.toMatchObject({ status: 401 });
  expect(await reopen(documentId)).toEqual(opened);
});

test("an unreadable edit is refused without changing the document", async () => {
  const { documentId, first, opened } = await openPage();
  await expect(
    send(owner, "commit", {
      ...writeFrom(opened, [rewrite(first, "Unreadable")]),
      update: Buffer.from("not an update").toString("base64"),
    }),
  ).rejects.toMatchObject({ reason: "refused" });
  expect(await reopen(documentId)).toEqual(opened);
});

test("a tab with an outdated editor is asked to reload", async () => {
  const { documentId } = await openPage();
  await expect(
    send(owner, "read", {
      documentId,
      stateVector: "AA==",
      version: "7.an-older-definition",
    }),
  ).rejects.toMatchObject({ reason: "outdated" });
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
  expect(document).toEqual(emptySnapshot(documentId));
  await commitFrom(document, [
    rewrite(firstBlockOf(document), "The first line"),
  ]);
  expect(await dateBlocks()).toEqual([
    expect.objectContaining({
      content: [expect.objectContaining({ text: "The first line" })],
      id: firstBlockOf(document),
    }),
  ]);
});

test("the feed gives today and the date asked for a document to type in, and lists only days with writing", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const { document } = await openDate();
  await commitFrom(document, [rewrite(firstBlockOf(document), "Written")]);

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
  const tab = await openDate();
  const { page } = await caller.journal.convertToPage({
    date,
    documentId: document.documentId,
    title: "Moved",
  });
  await commitFrom(tab.document, [rewrite(block, "Typed after the move")]);
  expect((await storedBlocks(db, page.document_id))[0]).toMatchObject({
    content: [{ text: "Typed after the move" }],
    id: block,
  });
  const next = await openDate();
  expect(next.document_id).toBe(next.document.documentId);
  expect(next.document_id).not.toBe(document.documentId);
});

test("a burst of edits starts one embedding run", async () => {
  const { documentId, first, opened } = await openPage();
  await commitFrom(opened, [rewrite(first, "One")]);
  await afterResponse();
  await commitFrom(await reopen(documentId), [rewrite(first, "Two")]);
  await afterResponse();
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
    await afterResponse();
    await commitFrom(await reopen(documentId), [rewrite(first, "Two")]);
    await afterResponse();
    expect(mocks.startEmbedding).toHaveBeenCalledTimes(2);
  } finally {
    log.mockRestore();
  }
});

type StreamedEvent = {
  documentId: string;
  type: string;
  revision?: number;
  update?: string;
};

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
  let isOpen = false;
  const authorize = async () => {
    if (isOpen && !(await isSignedIn())) return;
    isOpen = true;
    return userId;
  };
  const response = await streamOf(authorize, documentIds, disconnect.signal);
  const { body: stream } = response;
  if (!response.ok || !stream) return response.status;
  const received: StreamedEvent[] = [];
  const finished = (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of stream)
      for (const line of decoder.decode(chunk).split("\n"))
        if (line.startsWith('data: {"'))
          received.push(JSON.parse(line.slice(6)));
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

test("one stream carries edits, renames and moves, starting with the current state", async () => {
  const { documentId, first, opened, page } = await openPage();
  const tab = await followed(owner, [documentId]);
  if (typeof tab === "number") throw new Error(`Refused with ${tab}`);
  try {
    await expect.poll(() => tab.received).toHaveLength(2);
    expect(tab.received).toEqual([
      { documentId, revision: 0, type: "revision" },
      expect.objectContaining({ documentId, title: "Page", type: "title" }),
    ]);

    await commitFrom(opened, [rewrite(first, "Streamed")]);
    await expect.poll(() => tab.received).toHaveLength(3);
    const edit = tab.received[2];
    if (edit?.type !== "revision" || !edit.update)
      throw new Error("The edit was not streamed");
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

    const renamed = await rename(page.id, "Renamed");
    await expect
      .poll(() => tab.received[3])
      .toEqual({
        documentId,
        title: "Renamed",
        type: "title",
        updated_at: renamed,
      });
  } finally {
    await tab.close();
  }
});

/** A note with one paragraph that mentions `target`. */
async function mention(
  target: string,
  {
    account = owner,
    presentation = "badge",
    workspace = workspaces[account],
  }: {
    account?: keyof typeof workspaces;
    presentation?: "badge" | "card" | "link";
    workspace?: string;
  } = {},
) {
  const owned = { user_id: account, workspace_id: workspace };
  const [document] = await db.insert(schema.Document).values(owned).returning();
  if (!document) throw new Error("Missing document");
  const blockId = randomUUID();
  await db.transaction((tx) =>
    saveBlocks(tx, document, [paragraph(blockId, "Mentions a note")]),
  );
  // As the preset of each kind of reference saves it.
  await db.insert(schema.DocumentReference).values({
    ...owned,
    occurrence_path: "/content/1",
    presentation,
    source_block_id: blockId,
    source_document_id: document.id,
    target_document_id: target,
    target_key: `document:${target}`,
    target_kind: "document",
  });
  await documents.for(account).load(document.id);
  return document.id;
}

/** @returns When the page was renamed. */
async function rename(id: string, title: string, database: unknown = db) {
  const page = await caller.pages.getById({ id });
  if (!page) throw new Error("Missing page");
  const { updated_at } = await router
    .createCaller({ ...contextFor(owner), db: database } as TRPCContext)
    .pages.updateTitle({
      account: owner,
      documentId: page.document_id,
      id: randomUUID(),
      protocol: titleProtocol,
      replaces: page.title,
      title,
    });
  return updated_at;
}

const mentionsIn = (tab: { received: StreamedEvent[] }) =>
  tab.received.filter(({ type }) => type === "mentions");

test("a rename reaches the open notes that show the name, in every workspace of the person", async () => {
  const { documentId, page } = await openPage();
  const work = randomUUID();
  await db.insert(schema.Workspace).values({
    icon: "Briefcase",
    id: work,
    name: "Work",
    owner_id: owner,
  });
  await db
    .insert(schema.WorkspaceMember)
    .values({ position: 1, user_id: owner, workspace_id: work });
  const chip = await mention(documentId);
  const card = await mention(documentId, {
    presentation: "card",
    workspace: work,
  });
  // A plain link has its own text.
  const link = await mention(documentId, { presentation: "link" });
  const other = await mention((await openPage()).documentId);
  const foreign = await mention(documentId, { account: stranger });

  const tab = await followed(owner, [chip, card, link, other]);
  const theirs = await followed(stranger, [foreign]);
  if (typeof tab === "number" || typeof theirs === "number")
    throw new Error("Refused");
  try {
    // What they mention at first: all but the plain link.
    await expect.poll(() => mentionsIn(tab)).toHaveLength(3);
    tab.received.length = 0;

    const renamed = await rename(page.id, "Small balcony garden");
    await expect.poll(() => mentionsIn(tab)).toHaveLength(2);
    // Nothing else follows, and no event says what the name is.
    const last = await rename(page.id, "Balcony garden");
    await expect.poll(() => JSON.stringify(tab.received)).toContain(last);
    const [first, second] = mentionsIn(tab);
    const notes = [{ documentId, kind: "page", updatedAt: renamed }];
    expect([first, second]).toEqual(
      expect.arrayContaining([
        { documentId: chip, notes, type: "mentions" },
        { documentId: card, notes, type: "mentions" },
      ]),
    );
    expect(new Set(tab.received.map((event) => event.documentId))).toEqual(
      new Set([chip, card]),
    );
    expect(JSON.stringify(tab.received)).not.toContain("alcony");
    expect(mentionsIn(theirs)).toEqual([]);
  } finally {
    await Promise.all([tab.close(), theirs.close()]);
  }
});

test("a rename that is rolled back tells nobody", async () => {
  const { documentId, page } = await openPage();
  const chip = await mention(documentId);
  const tab = await followed(owner, [chip]);
  if (typeof tab === "number") throw new Error(`Refused with ${tab}`);
  try {
    await expect.poll(() => mentionsIn(tab)).toHaveLength(1);
    const breaking = new Proxy(db, {
      get: (target, key, receiver) =>
        key === "transaction"
          ? (run: (tx: unknown) => Promise<unknown>) =>
              db.transaction(async (tx) => {
                await run(tx);
                throw new Error("The connection broke");
              })
          : Reflect.get(target, key, receiver),
    });
    await expect(rename(page.id, "Never saved", breaking)).rejects.toThrow(
      "The connection broke",
    );
    // Notifications arrive in order, so the one of the failed rename would be first.
    await rename(page.id, "Saved");
    await expect.poll(() => mentionsIn(tab)).toHaveLength(2);
  } finally {
    await tab.close();
  }
});

test("a stream that opens again tells what was renamed in the meantime", async () => {
  const { documentId, page } = await openPage();
  const chip = await mention(documentId);
  const before = await followed(owner, [chip]);
  if (typeof before === "number") throw new Error(`Refused with ${before}`);
  await expect.poll(() => mentionsIn(before)).toHaveLength(1);
  await before.close();

  const renamed = await rename(page.id, "Renamed while offline");
  const after = await followed(owner, [chip]);
  if (typeof after === "number") throw new Error(`Refused with ${after}`);
  try {
    await expect
      .poll(() => mentionsIn(after))
      .toEqual([
        {
          documentId: chip,
          notes: [{ documentId, kind: "page", updatedAt: renamed }],
          type: "mentions",
        },
      ]);
  } finally {
    await after.close();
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
  const released = new Promise<boolean>((resolve) => {
    release = resolve;
  });
  const tab = await followed(owner, [documentId], () => released);
  if (typeof tab === "number") throw new Error(`Refused with ${tab}`);
  // Told right after the stream, so the stream has every edit once this has.
  const other = await followed(owner, [documentId]);
  if (typeof other === "number") throw new Error(`Refused with ${other}`);
  const mine = documents.for(owner);
  try {
    for (const text of texts)
      await (await mine.open(documentId)).save([rewrite(first, text)]);
    await expect.poll(() => other.received.at(-1)?.revision).toBe(texts.length);
    release(true);
    await expect
      .poll(() => tab.received)
      .toContainEqual(expect.objectContaining({ revision: texts.length }));
    return {
      edits: tab.received.flatMap((event) =>
        event.type === "revision" && event.revision ? [event] : [],
      ),
      opened,
    };
  } finally {
    release(true);
    await Promise.all([tab.close(), other.close()]);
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
  // The server must not keep an endless list for a slow tab.
  [
    "too much waits for a slow tab",
    Array.from({ length: 12 }, (_, i) => String(i % 10).repeat(5000)),
  ],
])("a tab only learns the latest revision when %s", async (_reason, texts) => {
  const { edits } = await receivedAfterWaiting(texts);
  expect(
    edits.map(({ revision, update }) => [revision, Boolean(update)]),
  ).toEqual([[texts.length, false]]);
});

test("converting a journal entry tells the tabs that show it or its name", async () => {
  const { document: opened } = await openDate();
  await commitFrom(opened, [
    {
      afterId: null,
      block: { content: "Draft", id: randomUUID(), type: "paragraph" },
      parentId: null,
      type: "insert",
    },
  ]);
  const chip = await mention(opened.documentId);
  const tab = await followed(owner, [opened.documentId, chip]);
  if (typeof tab === "number") throw new Error(`Refused with ${tab}`);
  try {
    await caller.journal.convertToPage({
      date,
      documentId: opened.documentId,
      title: "Moved",
    });
    await expect
      .poll(() => tab.received)
      .toContainEqual({ documentId: opened.documentId, type: "moved" });
    // Notes that mention the day show the name of the page from now on.
    await expect
      .poll(() => mentionsIn(tab).at(-1))
      .toMatchObject({
        documentId: chip,
        notes: [{ documentId: opened.documentId, kind: "page" }],
      });
  } finally {
    await tab.close();
  }
});

test("a lost database connection closes streams, and new ones reconnect", async () => {
  const { documentId, first, opened } = await openPage();
  const tab = await followed(owner, [documentId]);
  if (typeof tab === "number") throw new Error(`Refused with ${tab}`);
  const terminated = await client<{ terminated: boolean }[]>`
    select pg_terminate_backend(pid) as terminated
    from pg_stat_activity
    where datname = current_database()
      and application_name = 'journl_notifications'
  `;
  expect(terminated).toEqual([{ terminated: true }]);
  await tab.finished;

  const next = await followed(owner, [documentId]);
  if (typeof next === "number") throw new Error(`Refused with ${next}`);
  try {
    // Unknown or broken signals must not end the stream.
    await client.notify("journl_document_event", "not a signal");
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
    const receiptId = randomUUID();
    const receipt = await commitFrom(opened, [late], receiptId);
    expect(await commitFrom(opened, [late], receiptId)).toEqual(receipt);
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
