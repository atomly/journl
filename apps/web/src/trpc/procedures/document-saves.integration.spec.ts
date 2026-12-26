import { randomUUID } from "node:crypto";
import { eq, inArray } from "@acme/db";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { initTRPC } from "@trpc/server";
import { beforeEach, expect, test, vi } from "vitest";
import { titleProtocol } from "~/documents/title-protocol";
import { type BlockTransaction, saveBlocks } from "~/model/blocks";
import { createPostgresFixture } from "~/testing/postgres";
import { storedBlocks } from "~/testing/stored-blocks";
import type { TRPCContext } from "../trpc";
import { journalRouter } from "./journal";
import { pagesRouter } from "./pages";

const mocks = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@acme/db/client", () => ({
  get db() {
    return mocks.db;
  },
}));
vi.mock("~/env", () => ({ env: { PUBLIC_WEB_URL: "https://journl.example" } }));
vi.mock("~/workflows/document-embedding", () => ({
  startDocumentEmbedding: vi.fn(),
}));
vi.mock("~/explore/dispatch", () => ({ dispatchExploreRefresh: vi.fn() }));
vi.mock("../trpc", async () => {
  const { initTRPC } = await import("@trpc/server");
  const t = initTRPC.context<TRPCContext>().create();
  return {
    authenticatedProcedure: t.procedure,
    usageGuard: t.middleware(({ next }) => next()),
    workspaceProcedure: t.procedure,
  };
});

const { db, client, queries } = createPostgresFixture(
  Object.fromEntries(
    Object.entries(schema).filter(
      ([name]) =>
        name.startsWith("Explore") ||
        [
          "user",
          "Document",
          "DocumentEmbeddingOutbox",
          "Page",
          "DocumentCollaboration",
          "DocumentCommit",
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
mocks.db = db;
const owner = "save-safety-fixture";
const workspaceId = crypto.randomUUID();
const otherWorkspaceId = crypto.randomUUID();
const caller = initTRPC
  .context<TRPCContext>()
  .create()
  .router({
    journal: initTRPC.context<TRPCContext>().create().router(journalRouter),
    pages: initTRPC.context<TRPCContext>().create().router(pagesRouter),
  })
  .createCaller({
    db,
    session: { user: { id: owner } },
    workspaceId,
  } as TRPCContext);
const date = "2026-10-01";
const changes = (id: string, text: string) => [
  {
    args: {
      data: { content: [{ text, type: "text" }], props: {}, type: "paragraph" },
      id,
      parent_id: null,
    },
    type: "block_upsert" as const,
  },
];

beforeEach(async () => {
  await client.unsafe('TRUNCATE "user" CASCADE');
  await db
    .insert(schema.user)
    .values({ email: "save@example.invalid", id: owner, name: "Save fixture" });
  await createWorkspace(db, {
    icon: "House",
    id: workspaceId,
    name: "Personal",
    owner_id: owner,
  });
});

test("real Entries pagination isolates ambiguous sibling ordering without rewriting saved rows", async () => {
  const docs = [randomUUID(), randomUUID(), randomUUID()];
  for (const [index, documentId] of docs.entries()) {
    await db
      .insert(schema.Document)
      .values({ id: documentId, user_id: owner, workspace_id: workspaceId });
    await db.insert(schema.JournalEntry).values({
      date: `2020-01-${31 - index}`,
      document_id: documentId,
      user_id: owner,
      workspace_id: workspaceId,
    });
    const blocks = Array.from({ length: index === 1 ? 3 : 1 }, () =>
      randomUUID(),
    );
    await db.insert(schema.BlockNode).values(
      blocks.map((id) => ({
        data: { content: "Original stored writing", type: "paragraph" },
        document_id: documentId,
        id,
        user_id: owner,
        workspace_id: workspaceId,
      })),
    );
    if (index === 1)
      await db.insert(schema.BlockEdge).values([
        {
          document_id: documentId,
          from_id: blocks[0] as string,
          to_id: blocks[1] as string,
          type: "sibling",
          user_id: owner,
          workspace_id: workspaceId,
        },
        {
          document_id: documentId,
          from_id: blocks[0] as string,
          to_id: blocks[2] as string,
          type: "sibling",
          user_id: owner,
          workspace_id: workspaceId,
        },
      ]);
  }
  const originalNodes = await db
    .select()
    .from(schema.BlockNode)
    .orderBy(schema.BlockNode.id);
  const originalEdges = await db
    .select()
    .from(schema.BlockEdge)
    .orderBy(schema.BlockEdge.to_id);
  const first = await caller.journal.getFeed({ limit: 1 });
  expect(first.older).toBe("2020-01-31");
  expect(first.entries).toMatchObject([
    { document: { documentId: docs[0], state: expect.any(String) } },
  ]);
  // Only what was asked for is converted.
  const converted = await db
    .select({ id: schema.DocumentCollaboration.document_id })
    .from(schema.DocumentCollaboration)
    .where(inArray(schema.DocumentCollaboration.document_id, docs));
  expect(converted).toEqual([{ id: docs[0] }]);
  const second = await caller.journal.getFeed({
    cursor: { before: "2020-01-31" },
    limit: 1,
  });
  expect(second.older).toBe("2020-01-30");
  expect(second.entries).toMatchObject([
    { contentReadError: true, date: "2020-01-30" },
  ]);
  expect(second.entries[0]).not.toHaveProperty("document");
  const third = await caller.journal.getFeed({
    cursor: { before: "2020-01-30" },
    limit: 1,
  });
  expect(third.entries).toMatchObject([
    {
      date: "2020-01-29",
      document: { documentId: docs[2], state: expect.any(String) },
    },
  ]);
  expect(third.older).toBeNull();
  expect(JSON.stringify(second)).not.toContain("Original stored writing");
  expect(
    await db.select().from(schema.BlockNode).orderBy(schema.BlockNode.id),
  ).toEqual(originalNodes);
  expect(
    await db.select().from(schema.BlockEdge).orderBy(schema.BlockEdge.to_id),
  ).toEqual(originalEdges);
});

async function pageFixture() {
  const [document] = await db
    .insert(schema.Document)
    .values({ user_id: owner, workspace_id: workspaceId })
    .returning();
  if (!document) throw new Error("Document fixture missing");
  const [page] = await db
    .insert(schema.Page)
    .values({
      document_id: document.id,
      title: "Before",
      user_id: owner,
      workspace_id: workspaceId,
    })
    .returning();
  if (!page) throw new Error("Page fixture missing");
  const [node] = await db
    .insert(schema.TreeNode)
    .values({
      node_type: "page",
      page_id: page.id,
      user_id: owner,
      workspace_id: workspaceId,
    })
    .returning();
  if (!node) throw new Error("Page tree node fixture missing");
  await db
    .insert(schema.TreeEdge)
    .values({ node_id: node.id, user_id: owner, workspace_id: workspaceId });
  return page;
}

const save = (documentId: string, transactions: BlockTransaction[]) =>
  db.transaction((tx) =>
    saveBlocks(
      tx,
      { id: documentId, user_id: owner, workspace_id: workspaceId },
      transactions,
    ),
  );

/** Returns the document of a journal entry with the given blocks. */
async function journalFixture(transactions: BlockTransaction[]) {
  const { document } = await caller.journal.getByDate({ date });
  if (!document) throw new Error("Missing document");
  const { documentId } = document;
  await save(documentId, transactions);
  return documentId;
}

test("a page with damaged writing opens without a document", async () => {
  const documentId = randomUUID();
  await db
    .insert(schema.Document)
    .values({ id: documentId, user_id: owner, workspace_id: workspaceId });
  const pageId = randomUUID();
  await db.insert(schema.Page).values({
    document_id: documentId,
    id: pageId,
    title: "Summer in Lisbon",
    user_id: owner,
    workspace_id: workspaceId,
  });
  const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
  const owned = {
    document_id: documentId,
    user_id: owner,
    workspace_id: workspaceId,
  };
  await db.insert(schema.BlockNode).values(
    [first, second, third].map((id) => ({
      ...owned,
      data: { content: "Original stored writing", type: "paragraph" as const },
      id,
    })),
  );
  // Two blocks claim the same place.
  await db.insert(schema.BlockEdge).values(
    [second, third].map((id) => ({
      ...owned,
      from_id: first,
      to_id: id,
      type: "sibling" as const,
    })),
  );

  expect(await caller.pages.getById({ id: pageId })).toMatchObject({
    document: null,
    title: "Summer in Lisbon",
  });
  expect(await db.select().from(schema.BlockNode)).toHaveLength(3);
});

test("Journl content survives the existing save/read API with nested IDs and JSON-null table widths", async () => {
  const page = await pageFixture();
  const parent = randomUUID();
  const child = randomUUID();
  const table = randomUUID();
  const tableData = {
    content: {
      columnWidths: [null, 140],
      headerRows: 1,
      rows: [
        {
          cells: [
            {
              content: [
                { styles: { bold: true }, text: "Stored cell", type: "text" },
              ],
              props: { colspan: 1, rowspan: 1 },
              type: "tableCell",
            },
            { content: "Legacy text", type: "tableCell" },
          ],
        },
      ],
      type: "tableContent",
    },
    props: {},
    type: "table",
  };
  await save(page.document_id, [
    ...changes(parent, "Parent"),
    {
      args: {
        data: { content: "Nested writing", props: {}, type: "paragraph" },
        id: child,
        parent_id: parent,
      },
      type: "block_upsert",
    },
    {
      args: { data: tableData, id: table, parent_id: null },
      type: "block_upsert",
    },
    {
      args: { from_id: parent, to_id: table, type: "sibling" },
      type: "edge_insert",
    },
  ]);
  const saved = await caller.pages.getById({ id: page.id });
  expect(saved?.node_id).toEqual(expect.any(String));
  expect(saved?.edge_id).toEqual(expect.any(String));
  const blocks = await storedBlocks(db, page.document_id);
  expect(blocks.map((block) => block.id)).toEqual([parent, table]);
  expect(blocks[0]?.children?.[0]).toMatchObject({
    content: "Nested writing",
    id: child,
  });
  expect(blocks[1]).toMatchObject({
    content: {
      columnWidths: [undefined, 140],
      headerRows: 1,
      rows: [
        {
          cells: [
            { content: [{ styles: { bold: true }, text: "Stored cell" }] },
            { content: "Legacy text" },
          ],
        },
      ],
    },
  });
  const [stored] = await db
    .select()
    .from(schema.BlockNode)
    .where(eq(schema.BlockNode.id, table));
  expect(stored?.data).toEqual(tableData);
});

test("Tiptap save adapter retains a moved child when its former parent is removed", async () => {
  const { applyDocumentOperations, parseBlock } = await import(
    "@acme/document"
  );
  const { documentSaveTransactions } = await import(
    "~/documents/save-transactions"
  );
  const page = await pageFixture();
  const parent = randomUUID();
  const child = randomUUID();
  const sibling = randomUUID();
  const before = [
    parseBlock({
      children: [{ content: "Child writing", id: child, type: "paragraph" }],
      content: "Parent",
      id: parent,
      type: "paragraph",
    }),
    parseBlock({ content: "Sibling", id: sibling, type: "paragraph" }),
  ];
  await save(page.document_id, documentSaveTransactions([], before));
  const after = applyDocumentOperations(before, [
    { afterId: sibling, id: child, parentId: null, type: "move" },
    { id: parent, type: "remove" },
  ]);
  await save(page.document_id, documentSaveTransactions(before, after));
  const blocks = await storedBlocks(db, page.document_id);
  expect(blocks.map((block) => block.id)).toEqual([sibling, child]);
  expect(blocks[1]).toMatchObject({
    content: "Child writing",
    id: child,
  });
  expect(
    await db
      .select()
      .from(schema.BlockNode)
      .where(eq(schema.BlockNode.id, parent)),
  ).toHaveLength(0);
});

test("converting a journal entry transfers its document and leaves an indexed page reference atomically", async () => {
  const first = randomUUID();
  const child = randomUUID();
  const second = randomUUID();
  const documentId = await journalFixture([
    ...changes(first, "First"),
    {
      args: {
        data: { content: "Nested", type: "paragraph" },
        id: child,
        parent_id: first,
      },
      type: "block_upsert",
    },
    ...changes(second, "Second"),
    {
      args: { from_id: first, to_id: second, type: "sibling" },
      type: "edge_insert",
    },
  ]);
  const originalNodes = await db.select().from(schema.BlockNode);
  const originalEdges = await db.select().from(schema.BlockEdge);
  const moved = await caller.journal.convertToPage({
    date,
    documentId,
    title: "Moved writing",
  });
  expect(moved.page.document_id).toBe(documentId);
  const entry = await caller.journal.getByDate({ date });
  const replacementId = entry.document?.documentId;
  if (!replacementId) throw new Error("Missing journal document");
  expect(replacementId).not.toBe(documentId);
  expect(
    await db
      .select()
      .from(schema.BlockNode)
      .where(eq(schema.BlockNode.document_id, documentId)),
  ).toEqual(expect.arrayContaining(originalNodes));
  expect(
    await db
      .select()
      .from(schema.BlockEdge)
      .where(eq(schema.BlockEdge.document_id, documentId)),
  ).toEqual(originalEdges);
  expect((await storedBlocks(db, replacementId))[0]).toMatchObject({
    props: { documentId, url: `/w/${workspaceId}/pages/${moved.page.id}` },
    type: "referenceCard",
  });
  expect(await caller.pages.getById({ id: moved.page.id })).toMatchObject({
    document: { documentId },
    node_id: expect.any(String),
  });
  expect(await storedBlocks(db, documentId)).toMatchObject([
    { children: [{ id: child }], id: first },
    { id: second },
  ]);
  const refs = await db
    .select()
    .from(schema.DocumentReference)
    .where(eq(schema.DocumentReference.source_document_id, replacementId));
  expect(refs).toHaveLength(1);
  expect(refs[0]?.target_document_id).toBe(documentId);
  await expect(
    caller.journal.convertToPage({
      date,
      documentId,
      title: "Duplicate",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await db.select().from(schema.Page)).toHaveLength(1);
});

test("stale and foreign journal conversions cannot create a page or overwrite the entry", async () => {
  const documentId = await journalFixture(changes(randomUUID(), "Original"));
  await db.insert(schema.user).values({
    email: "other@example.invalid",
    id: "other-owner",
    name: "Other",
  });
  await createWorkspace(db, {
    icon: "House",
    id: otherWorkspaceId,
    name: "Personal",
    owner_id: "other-owner",
  });
  const [foreign] = await db
    .insert(schema.Document)
    .values({ user_id: "other-owner", workspace_id: otherWorkspaceId })
    .returning();
  if (!foreign) throw new Error("Missing foreign document");
  await db.insert(schema.JournalEntry).values({
    date,
    document_id: foreign.id,
    user_id: "other-owner",
    workspace_id: otherWorkspaceId,
  });
  await expect(
    caller.journal.convertToPage({
      date,
      documentId: foreign.id,
      title: "Foreign",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(
    caller.journal.convertToPage({
      date,
      documentId: randomUUID(),
      title: "Stale",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await db.select().from(schema.Page)).toHaveLength(0);
  expect(await db.select().from(schema.Document)).toHaveLength(2);
  expect(await caller.journal.getByDate({ date })).toMatchObject({
    document_id: documentId,
  });
});

/** Rename a page as a browser does. */
const rename = (
  documentId: string,
  {
    id = randomUUID(),
    ...titles
  }: { id?: string; replaces: string; title: string },
) =>
  caller.pages.updateTitle({
    account: owner,
    documentId,
    id,
    protocol: titleProtocol,
    ...titles,
  });

test("a rename that arrives twice is saved once, whatever happened between", async () => {
  const page = await pageFixture();
  // Opening it makes the row that keeps the IDs.
  await caller.pages.getById({ id: page.id });
  const first = {
    id: randomUUID(),
    replaces: page.title,
    title: "Shopping list",
  };
  expect(await rename(page.document_id, first)).toMatchObject({
    keepsIds: true,
    saved: true,
    title: "Shopping list",
  });
  await rename(page.document_id, {
    replaces: "Shopping list",
    title: page.title,
  });
  const repeated = await rename(page.document_id, first);
  expect(repeated).toMatchObject({ saved: true, title: page.title });

  // Two people choose the same name. The second one is known too.
  const same = {
    id: randomUUID(),
    replaces: "Something else",
    title: page.title,
  };
  expect(await rename(page.document_id, same)).toMatchObject({ saved: true });
  await rename(page.document_id, { replaces: page.title, title: "Later" });
  expect(await rename(page.document_id, same)).toMatchObject({
    saved: true,
    title: "Later",
  });
});

test("a rename of another title changes nothing and answers with the current one", async () => {
  const page = await pageFixture();
  await caller.pages.getById({ id: page.id });
  const answer = await rename(page.document_id, {
    replaces: "Old",
    title: "New",
  });
  expect(answer).toMatchObject({ saved: false, title: page.title });
  expect(answer.updated_at).toBe(
    (await caller.pages.getById({ id: page.id }))?.updated_at,
  );
});

test("two renames at the same moment can't both be saved", async () => {
  const page = await pageFixture();
  const answers = await Promise.all(
    ["One", "Two"].map((title) =>
      rename(page.document_id, { replaces: page.title, title }),
    ),
  );
  expect(answers.map(({ saved }) => saved).sort()).toEqual([false, true]);
  expect(answers[0]?.title).toBe(answers[1]?.title);
});

test("a page that nobody opened is renamed, and says that it keeps no IDs", async () => {
  const page = await pageFixture();
  expect(
    await rename(page.document_id, { replaces: page.title, title: "Renamed" }),
  ).toMatchObject({ keepsIds: false, saved: true, title: "Renamed" });
  // The row holds the writing. A rename doesn't know it.
  expect(await db.select().from(schema.DocumentCollaboration)).toEqual([]);
  expect(await db.select().from(schema.DocumentCommit)).toEqual([]);
});

test("a rename from an older tab, or for another account, is refused", async () => {
  const page = await pageFixture();
  const change = {
    account: owner,
    documentId: page.document_id,
    id: randomUUID(),
    protocol: titleProtocol,
    replaces: page.title,
    title: "Renamed",
  };
  await expect(
    caller.pages.updateTitle({ ...change, protocol: titleProtocol - 1 }),
  ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  await expect(
    caller.pages.updateTitle({ ...change, account: "somebody" }),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  expect((await caller.pages.getById({ id: page.id }))?.title).toBe(page.title);
});

test("a saved date transfers its shared content once and verifies the revision before editing", async () => {
  const documentId = randomUUID();
  await db
    .insert(schema.Document)
    .values({ id: documentId, user_id: owner, workspace_id: workspaceId });
  await db.insert(schema.JournalEntry).values({
    date,
    document_id: documentId,
    user_id: owner,
    workspace_id: workspaceId,
  });
  await db.insert(schema.BlockNode).values({
    data: { content: "Saved writing", type: "paragraph" },
    document_id: documentId,
    id: randomUUID(),
    user_id: owner,
    workspace_id: workspaceId,
  });
  const before = { cursor: { before: "2026-10-02" }, limit: 1 };
  const page = await caller.journal.getFeed(before);
  const entry = page.entries[0];
  expect(entry).not.toHaveProperty("blocks");
  expect(entry?.document).toEqual({
    documentId,
    revision: 0,
    state: expect.any(String),
  });
  // Later reads need one query for the writing and one for the names of the
  // notes that it refers to, however many days load. Scrolling stays fast.
  queries.length = 0;
  const later = await caller.journal.getFeed(before);
  expect(later.entries).toEqual([entry]);
  expect(queries).toHaveLength(2);
});
