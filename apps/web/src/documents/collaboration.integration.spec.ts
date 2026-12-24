import { randomUUID } from "node:crypto";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { eq } from "@acme/db";
import type * as DatabaseClient from "@acme/db/client";
import * as schema from "@acme/db/schema";
import type { DocumentOperation } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import {
  emptyDocumentState,
  emptyParagraphId,
} from "@acme/document/empty-document";
import { initTRPC } from "@trpc/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";
import { documentRouter } from "~/trpc/procedures/document";
import { journalRouter } from "~/trpc/procedures/journal";
import { pagesRouter } from "~/trpc/procedures/pages";
import { saveBlocks } from "~/trpc/shared/block-transaction";
import type { TRPCContext } from "~/trpc/trpc";
import { listWorkspaces } from "~/workspaces/server";
import { documentServer } from "./document-adapter";
import { subscribeToDocuments } from "./event-hub";
import { streamDocumentEvents } from "./event-stream";
import { type DocumentEvent, zDocumentEvent } from "./events";
import { documentProtocol } from "./protocol";
import { documentEventChannel } from "./publish-event";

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
    protectedProcedure: t.procedure,
    usageGuard: t.middleware(({ next }) => next()),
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
const date = "2026-10-01";
const t = initTRPC.context<TRPCContext>().create();
const router = t.router({
  document: t.router(documentRouter),
  journal: t.router(journalRouter),
  pages: t.router(pagesRouter),
});
let afterResponse: Promise<unknown>[] = [];
const contextFor = (userId: string) =>
  ({
    afterResponse: (task: () => Promise<unknown>) => {
      afterResponse.push(task());
    },
    db,
    session: { user: { id: userId } },
    workspaceId: userId,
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
  for (const account of [owner, stranger]) await listWorkspaces(db, account);
});
afterEach(async () => {
  await Promise.all(afterResponse);
  vi.unstubAllEnvs();
});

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
    .values({ user_id: owner, workspace_id: owner })
    .returning();
  if (!document) throw new Error("Missing document");
  const [page] = await db
    .insert(schema.Page)
    .values({
      document_id: document.id,
      title: "Page",
      user_id: owner,
      workspace_id: owner,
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
  const opened = await caller.document.open({
    documentId: document.id,
    protocol: documentProtocol,
  });
  return { documentId: document.id, first, opened, page, second, third };
}

/** Commit block operations the way a browser tab with `opened` state would. */
function commitFrom(
  opened: { documentId: string; revision: number; state: string | null },
  operations: DocumentOperation[],
  id = randomUUID(),
) {
  if (opened.state === null) throw new Error("Expected a full document");
  const replica = createCollaborativeDocument({
    definition: journlDocument,
    update: bytes(opened.state),
  });
  try {
    const update = replica.edit(operations);
    if (!update) throw new Error("Missing local edit");
    return caller.document.commit({
      base: opened.revision,
      documentId: opened.documentId,
      id,
      protocol: documentProtocol,
      update: Buffer.from(update).toString("base64"),
    });
  } finally {
    replica.destroy();
  }
}

const savedBlocks = async (pageId: string) =>
  (await caller.pages.getById({ id: pageId }))?.blocks;
const reopen = (documentId: string) =>
  caller.document.open({ documentId, protocol: documentProtocol });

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

    const saved = await savedBlocks(page.id);
    expect(saved?.map((block) => block.id)).toEqual(
      kind === "move" ? [second, first, third] : [first, second, third],
    );
    expect(saved?.find((block) => block.id === first)?.type).toBe(
      kind === "move" ? "paragraph" : "heading",
    );
    expect(saved?.find((block) => block.id === third)).toMatchObject({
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
    expect(await commitFrom(opened, [one])).toMatchObject({
      appliedAsSent: true,
    });
    expect(await commitFrom(opened, [two])).not.toHaveProperty("appliedAsSent");

    const expected = [
      { id: second },
      { content: [{ text: "Typed while moving" }], id: first },
      { id: third },
    ];
    expect(await savedBlocks(page.id)).toMatchObject(expected);
    const tab = createCollaborativeDocument({
      definition: journlDocument,
      update: bytes(opened.state),
    });
    try {
      const missing = await caller.document.sync({
        documentId: opened.documentId,
        protocol: documentProtocol,
        revision: opened.revision,
        vector: Buffer.from(tab.stateVector()).toString("base64"),
      });
      expect(missing.guardedRevision).toBeGreaterThan(opened.revision);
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
  const agent = await documentServer(contextFor(owner)).open(documentId);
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

  expect(await savedBlocks(page.id)).toMatchObject([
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
    const agent = await documentServer(contextFor(owner)).open(documentId);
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
    expect(await savedBlocks(page.id)).toMatchObject(expected);
    expect(await savedBlocks(page.id)).toHaveLength(2);
  },
);

test("typing into a block that was just removed stays, however long it goes on", async () => {
  const { documentId, first, opened, page, second, third } = await openPage();
  const typist = createCollaborativeDocument({
    definition: journlDocument,
    update: bytes(opened.state),
  });
  const start = typist.stateVector();
  const type = (text: string, resumes?: string, id = randomUUID()) => {
    typist.edit([rewrite(second, text)]);
    const update = Buffer.from(typist.updateSince(start)).toString("base64");
    const saved = caller.document.commit({
      base: opened.revision,
      documentId,
      id,
      protocol: documentProtocol,
      resumes,
      update,
    });
    return saved.then(() => update);
  };
  try {
    await commitFrom(opened, [{ id: second, type: "remove" }]);
    // Each write is sent before the tab has read what the last one became.
    const one = await type("Second, on");
    const two = await type("Second, once more", one);
    await type("Second, once more, and done", two);
  } finally {
    typist.destroy();
  }
  const saved = await savedBlocks(page.id);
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
  expect(await savedBlocks(page.id)).toMatchObject([expected, {}, {}]);
  // Every tab ends up with the same document.
  const reopened = createCollaborativeDocument({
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
  expect((await savedBlocks(page.id))?.length).toBe(1);
});

test("a slow agent still merges after more commits than the server keeps", async () => {
  const { documentId, first, opened, page, second, third } = await openPage();
  const agent = await documentServer(contextFor(owner)).open(documentId);
  let current = opened;
  for (let index = 0; index < 40; index++) {
    await commitFrom(current, [rewrite(third, `Typing ${index}`)]);
    current = await reopen(documentId);
  }
  await agent.save([
    { afterId: second, id: first, parentId: null, type: "move" },
  ]);
  expect((await savedBlocks(page.id))?.map((block) => block.id)).toEqual([
    second,
    first,
    third,
  ]);
});

/** One edit to `opened`, in the form that BetterEditor sends. */
function writeFrom(
  opened: { documentId: string; revision: number; state: string },
  operations: DocumentOperation[],
) {
  const tab = createCollaborativeDocument({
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

test("an offline edit merges however much was saved since, once its base is sent", async () => {
  const { documentId, first, page, second, third } = await openPage();
  const documents = documentServer(contextFor(owner));
  const opened = await documents.load(documentId);
  const late = writeFrom(opened, [rewrite(first, "First, typed offline")]);
  const move = { afterId: third, id: first, parentId: null } as const;
  await documents.commit(writeFrom(opened, [{ ...move, type: "move" }]));
  for (let index = 0; index < 40; index++)
    await documents.commit(
      writeFrom(await documents.load(documentId), [
        rewrite(third, `Typing ${index}`),
      ]),
    );

  expect(await documents.commit(late)).toEqual({
    latest: { documentId, revision: 41 },
    saved: false,
  });
  const { saved } = await documents.commit({
    ...late,
    baseState: opened.state,
  });

  expect(saved).toBe(true);
  expect(await savedBlocks(page.id)).toMatchObject([
    { id: second },
    { content: [{ text: "Typing 39" }], id: third },
    { content: [{ text: "First, typed offline" }], id: first },
  ]);
});

test("edits that ten writers save at the same moment are all kept", async () => {
  const { documentId, first, page } = await openPage();
  const documents = documentServer(contextFor(owner));
  const opened = await documents.load(documentId);
  const ids = Array.from({ length: 10 }, () => randomUUID());

  const receipts = await Promise.all(
    ids.map((id) =>
      documents.commit(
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
  const blocks = await savedBlocks(page.id);
  expect(blocks?.map(({ id }) => id)).toEqual(expect.arrayContaining(ids));
});

test("canceling an agent undoes everything it was about to save", async () => {
  const { documentId, first, opened, page } = await openPage();
  const before = await savedBlocks(page.id);
  const agent = await documentServer(contextFor(owner)).open(documentId);
  const canceled = new AbortController();
  canceled.abort(new Error("Stopped"));

  await expect(
    agent.save([rewrite(first, "Unwanted")], { signal: canceled.signal }),
  ).rejects.toThrow("Stopped");

  expect(await savedBlocks(page.id)).toEqual(before);
  expect(await reopen(documentId)).toEqual(opened);
});

test("clearing a document leaves one empty paragraph to type in", async () => {
  const { documentId, first, page, second, third } = await openPage();
  const agent = await documentServer(contextFor(owner)).open(documentId);
  await agent.save(
    [first, second, third].map((id) => ({ id, type: "remove" })),
  );
  expect(await savedBlocks(page.id)).toEqual([
    expect.objectContaining({ type: "paragraph" }),
  ]);
});

test("an agent without changes saves nothing", async () => {
  const { documentId } = await caller.journal.open({
    date,
    protocol: documentProtocol,
  });
  const agent = await documentServer(contextFor(owner)).open(documentId);
  expect(await agent.save([])).toEqual({
    changed: false,
    revision: 0,
  });
  expect(await caller.journal.getByDate({ date })).toEqual({ date });
});

test("a document cannot be opened, read, written or followed by someone else", async () => {
  const { documentId, opened } = await openPage();
  const other = router.createCaller(contextFor(stranger));
  const input = { documentId, protocol: documentProtocol };
  for (const attempt of [
    () => other.document.open(input),
    () => other.document.sync({ ...input, revision: -1 }),
    () =>
      other.document.commit({
        ...input,
        base: opened.revision,
        id: randomUUID(),
        update: opened.state,
      }),
  ])
    await expect(attempt()).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(
    documentServer(contextFor(stranger)).open(documentId),
  ).rejects.toMatchObject({ reason: "missing" });
  expect(await followed(stranger, [documentId])).toBe(404);
});

test("an unreadable edit is refused without changing the document", async () => {
  const { documentId, opened } = await openPage();
  await expect(
    caller.document.commit({
      base: opened.revision,
      documentId,
      id: randomUUID(),
      protocol: documentProtocol,
      update: Buffer.from("not an update").toString("base64"),
    }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(await reopen(documentId)).toEqual(opened);
});

test("a tab with an outdated editor is asked to reload", async () => {
  const { documentId } = await openPage();
  await expect(
    caller.document.open({ documentId, protocol: documentProtocol - 1 }),
  ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
});

test("a stale Journal tab must reload before opening an empty date", async () => {
  // @ts-expect-error Simulate a tab opened before Journal sent its protocol.
  await expect(caller.journal.open({ date })).rejects.toMatchObject({
    code: "PRECONDITION_FAILED",
  });
  await expect(
    caller.journal.open({ date, protocol: documentProtocol - 1 }),
  ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
});

test("two tabs write the first lines of an empty date into one entry", async () => {
  const [one, two] = await Promise.all([
    caller.journal.open({ date, protocol: documentProtocol }),
    caller.journal.open({ date, protocol: documentProtocol }),
  ]);
  expect(one).toEqual(two);
  expect(one.persisted).toBe(false);
  expect(await caller.journal.getByDate({ date })).toEqual({ date });

  const insert = (content: string): DocumentOperation => ({
    afterId: null,
    block: { content, id: randomUUID(), type: "paragraph" },
    parentId: null,
    type: "insert",
  });
  await Promise.all([
    commitFrom(one, [insert("Left")]),
    commitFrom(two, [insert("Right")]),
  ]);
  const entry = await caller.journal.getByDate({ date });
  expect(entry).toMatchObject({ document_id: one.documentId });
  if (!("blocks" in entry)) throw new Error("Missing entry");
  expect(entry.blocks).toHaveLength(3);
  for (const text of ["Left", "Right"])
    expect(entry.blocks).toContainEqual(
      expect.objectContaining({ content: [expect.objectContaining({ text })] }),
    );
  expect(
    await caller.journal.open({ date, protocol: documentProtocol }),
  ).toMatchObject({
    documentId: one.documentId,
    persisted: true,
    revision: 2,
  });
});

test("a browser's proposed document becomes the date's entry, starting from the paragraph it showed", async () => {
  const proposed = randomUUID();
  // The browser shows and types into its own copy before the server answers.
  const seeded = Buffer.from(emptyDocumentState(proposed)).toString("base64");
  const browser = { documentId: proposed, revision: 0, state: seeded };

  const opened = await caller.journal.open({
    date,
    propose: proposed,
    protocol: documentProtocol,
  });
  expect(opened).toMatchObject({
    documentId: proposed,
    persisted: false,
    revision: 0,
    state: seeded,
  });
  const later = await caller.journal.open({
    date,
    propose: randomUUID(),
    protocol: documentProtocol,
  });
  expect(later.documentId).toBe(proposed);

  await commitFrom(browser, [
    {
      data: { content: "Typed at once", type: "paragraph" },
      id: emptyParagraphId(proposed),
      type: "update",
    },
  ]);
  const entry = await caller.journal.getByDate({ date });
  if (!("blocks" in entry)) throw new Error("Missing entry");
  expect(entry).toMatchObject({ document_id: proposed });
  // One paragraph: the server's empty document was the browser's.
  expect(entry.blocks).toEqual([
    expect.objectContaining({
      content: [expect.objectContaining({ text: "Typed at once" })],
      id: emptyParagraphId(proposed),
    }),
  ]);
});

test("a proposed ID that is already in use is never reused", async () => {
  const { documentId: taken } = await openPage();
  const other = router.createCaller(contextFor(stranger));
  const opened = await other.journal.open({
    date,
    propose: taken,
    protocol: documentProtocol,
  });
  expect(opened.documentId).not.toBe(taken);
  expect(opened.state).toBe(
    Buffer.from(emptyDocumentState(opened.documentId)).toString("base64"),
  );
});

test("a feed snapshot cannot confirm a stale revision, another owner or a converted date", async () => {
  const opened = await caller.journal.open({
    date,
    protocol: documentProtocol,
  });
  const id = randomUUID();
  await commitFrom(opened, [
    {
      afterId: null,
      block: { content: "Original", id, type: "paragraph" },
      parentId: null,
      type: "insert",
    },
  ]);
  const feed = await caller.journal.getEntries({
    cursor: "2026-10-02",
    limit: 1,
  });
  const row = feed.timeline[0];
  if (!row || !("initial" in row) || !row.initial)
    throw new Error("Expected saved state");
  const { documentId, revision } = row.initial;
  const request = {
    date,
    known: { documentId, revision },
    protocol: documentProtocol,
  };
  const other = router.createCaller(contextFor(stranger));
  expect(
    (await other.journal.getEntries({ cursor: "2026-10-02", limit: 1 }))
      .timeline,
  ).toEqual([]);
  const separate = await other.journal.open(request);
  expect(separate.documentId).not.toBe(documentId);
  expect(separate.persisted).toBe(false);
  await commitFrom(row.initial, [rewrite(id, "Typed before subscription")]);
  const latest = await caller.journal.open(request);
  expect(latest.revision).toBe(revision + 1);
  expect(latest.state).toEqual(expect.any(String));
  await caller.journal.convertToPage({ date, documentId, title: "Moved" });
  const replacement = await caller.journal.open(request);
  expect(replacement.documentId).not.toBe(documentId);
  expect(replacement.state).toEqual(expect.any(String));
});

test("a tab that still shows a converted journal entry keeps writing to the page", async () => {
  const opened = await caller.journal.open({
    date,
    protocol: documentProtocol,
  });
  const block = randomUUID();
  await commitFrom(opened, [
    {
      afterId: null,
      block: { content: "Draft", id: block, type: "paragraph" },
      parentId: null,
      type: "insert",
    },
  ]);
  const tab = await caller.journal.open({ date, protocol: documentProtocol });
  const { page } = await caller.journal.convertToPage({
    date,
    documentId: opened.documentId,
    title: "Moved",
  });
  await commitFrom(tab, [rewrite(block, "Typed after the move")]);
  expect((await savedBlocks(page.id))?.[0]).toMatchObject({
    content: [{ text: "Typed after the move" }],
    id: block,
  });
  const next = await caller.journal.open({ date, protocol: documentProtocol });
  expect(next.documentId).not.toBe(opened.documentId);
  expect(next.persisted).toBe(true);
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
  const stream = await streamDocumentEvents({
    documentIds,
    isSignedIn,
    signal: disconnect.signal,
    userId,
  });
  if (typeof stream === "number") return stream;
  const received: DocumentEvent[] = [];
  const finished = (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of stream)
      for (const line of decoder.decode(chunk).split("\n")) {
        const event = zDocumentEvent.safeParse(
          line.startsWith("data: ") ? JSON.parse(line.slice(6)) : undefined,
        );
        if (event.success) received.push(event.data);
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
    const replica = createCollaborativeDocument({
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

    const current = await caller.pages.getById({ id: page.id });
    if (!current) throw new Error("Missing page");
    const renamed = await caller.pages.updateTitle({
      expected_updated_at: current.updated_at,
      id: page.id,
      title: "Renamed",
    });
    await expect
      .poll(() => tab.received[3])
      .toEqual({
        documentId,
        title: "Renamed",
        type: "title",
        updatedAt: renamed.updated_at,
      });
  } finally {
    await tab.close();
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
  const announced: number[] = [];
  const { unsubscribe } = subscribeToDocuments([documentId], (signal) => {
    if (signal.type === "revision") announced.push(signal.revision);
  });
  const documents = documentServer(contextFor(owner));
  try {
    for (const text of texts)
      await (await documents.open(documentId)).save([rewrite(first, text)]);
    await expect.poll(() => announced.at(-1)).toBe(texts.length);
    release(true);
    await expect
      .poll(() => tab.received)
      .toContainEqual(expect.objectContaining({ revision: texts.length }));
    return {
      edits: tab.received.flatMap((event) =>
        event.type === "revision" && event.revision > 0 ? [event] : [],
      ),
      opened,
    };
  } finally {
    unsubscribe();
    release(true);
    await tab.close();
  }
}

test("a tab that falls behind receives every edit, not just the last revision", async () => {
  const { edits, opened } = await receivedAfterWaiting(["One", "Two", "Three"]);
  expect(edits.map(({ revision }) => revision)).toEqual([1, 2, 3]);
  const replica = createCollaborativeDocument({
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

test("converting a journal entry tells the tabs that show it", async () => {
  const opened = await caller.journal.open({
    date,
    protocol: documentProtocol,
  });
  await commitFrom(opened, [
    {
      afterId: null,
      block: { content: "Draft", id: randomUUID(), type: "paragraph" },
      parentId: null,
      type: "insert",
    },
  ]);
  const tab = await followed(owner, [opened.documentId]);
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
    await client.notify(documentEventChannel, "not a signal");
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
    const replica = createCollaborativeDocument({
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
      expect((await savedBlocks(page.id))?.[0]).toMatchObject(expected);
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
