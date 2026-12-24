import { randomUUID } from "node:crypto";
import { eq } from "@acme/db";
import * as schema from "@acme/db/schema";
import { initTRPC } from "@trpc/server";
import { beforeEach, expect, test, vi } from "vitest";
import { documentProtocol } from "~/documents/protocol";
import { createPostgresFixture } from "~/testing/postgres";
import { listWorkspaces } from "~/workspaces/server";
import { type BlockTransaction, saveBlocks } from "../shared/block-transaction";
import type { TRPCContext } from "../trpc";
import { journalRouter } from "./journal";
import { pagesRouter } from "./pages";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("~/env", () => ({ env: { PUBLIC_WEB_URL: "https://journl.example" } }));
vi.mock("~/workflows/document-embedding", () => ({
  startDocumentEmbedding: vi.fn(),
}));
vi.mock("~/explore/dispatch", () => ({ dispatchExploreRefresh: vi.fn() }));
vi.mock("../trpc", async () => {
  const { initTRPC } = await import("@trpc/server");
  const t = initTRPC.context<TRPCContext>().create();
  return {
    protectedProcedure: t.procedure,
    usageGuard: t.middleware(({ next }) => next()),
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
const owner = "save-safety-fixture";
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
    workspaceId: owner,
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
  await listWorkspaces(db, owner);
});

test("real Entries pagination isolates ambiguous sibling ordering without rewriting saved rows", async () => {
  const docs = [randomUUID(), randomUUID(), randomUUID()];
  for (const [index, documentId] of docs.entries()) {
    await db
      .insert(schema.Document)
      .values({ id: documentId, user_id: owner, workspace_id: owner });
    await db.insert(schema.JournalEntry).values({
      date: `2020-01-${31 - index}`,
      document_id: documentId,
      user_id: owner,
      workspace_id: owner,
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
        workspace_id: owner,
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
          workspace_id: owner,
        },
        {
          document_id: documentId,
          from_id: blocks[0] as string,
          to_id: blocks[2] as string,
          type: "sibling",
          user_id: owner,
          workspace_id: owner,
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
  const first = await caller.journal.getEntries({ limit: 1 });
  expect(first.nextPage).toBe("2020-01-31");
  expect(first.timeline[0]).toMatchObject({
    initial: { documentId: docs[0], state: expect.any(String) },
  });
  expect(await db.select().from(schema.DocumentCollaboration)).toHaveLength(1);
  const second = await caller.journal.getEntries({
    cursor: first.nextPage,
    limit: 1,
  });
  expect(second.nextPage).toBe("2020-01-30");
  expect(second.timeline[0]).toMatchObject({
    contentReadError: true,
    date: "2020-01-30",
  });
  expect(second.timeline[0]).not.toHaveProperty("blocks");
  const third = await caller.journal.getEntries({
    cursor: second.nextPage,
    limit: 1,
  });
  expect(third.timeline[0]).toMatchObject({
    date: "2020-01-29",
    initial: { documentId: docs[2], state: expect.any(String) },
  });
  expect(third.nextPage).toBeNull();
  const timeline = await caller.journal.getTimeline({
    cursor: new Date("2020-01-31T12:00:00").getTime(),
    limit: 4,
  });
  expect(timeline.timeline).toEqual([
    first.timeline[0],
    second.timeline[0],
    third.timeline[0],
    { date: "2020-01-28" },
  ]);
  expect(second.timeline[0]).not.toHaveProperty("initial");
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
    .values({ user_id: owner, workspace_id: owner })
    .returning();
  if (!document) throw new Error("Document fixture missing");
  const [page] = await db
    .insert(schema.Page)
    .values({
      document_id: document.id,
      title: "Before",
      user_id: owner,
      workspace_id: owner,
    })
    .returning();
  if (!page) throw new Error("Page fixture missing");
  const [node] = await db
    .insert(schema.TreeNode)
    .values({
      node_type: "page",
      page_id: page.id,
      user_id: owner,
      workspace_id: owner,
    })
    .returning();
  if (!node) throw new Error("Page tree node fixture missing");
  await db
    .insert(schema.TreeEdge)
    .values({ node_id: node.id, user_id: owner, workspace_id: owner });
  return page;
}

const save = (documentId: string, transactions: BlockTransaction[]) =>
  db.transaction((tx) =>
    saveBlocks(
      tx,
      { id: documentId, user_id: owner, workspace_id: owner },
      transactions,
    ),
  );

/** Returns the document of a journal entry with the given blocks. */
async function journalFixture(transactions: BlockTransaction[]) {
  const { documentId } = await caller.journal.open({
    date,
    protocol: documentProtocol,
  });
  await save(documentId, transactions);
  return documentId;
}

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
  expect(saved?.blocks?.map((block) => block.id)).toEqual([parent, table]);
  expect(saved?.blocks?.[0].children?.[0]).toMatchObject({
    content: "Nested writing",
    id: child,
  });
  expect(saved?.blocks?.[1]).toMatchObject({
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
  const read = await caller.pages.getById({ id: page.id });
  expect(read?.blocks?.map((block) => block.id)).toEqual([sibling, child]);
  expect(read?.blocks?.[1]).toMatchObject({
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
  expect(moved.entry.document_id).not.toBe(documentId);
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
  expect(moved.entry.blocks[0]).toMatchObject({
    props: { documentId, url: `/w/${owner}/pages/${moved.page.id}` },
    type: "referenceCard",
  });
  expect(await caller.pages.getById({ id: moved.page.id })).toMatchObject({
    blocks: [{ children: [{ id: child }], id: first }, { id: second }],
    node_id: expect.any(String),
  });
  const refs = await db
    .select()
    .from(schema.DocumentReference)
    .where(
      eq(schema.DocumentReference.source_document_id, moved.entry.document_id),
    );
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
  await listWorkspaces(db, "other-owner");
  const [foreign] = await db
    .insert(schema.Document)
    .values({ user_id: "other-owner", workspace_id: "other-owner" })
    .returning();
  if (!foreign) throw new Error("Missing foreign document");
  await db.insert(schema.JournalEntry).values({
    date,
    document_id: foreign.id,
    user_id: "other-owner",
    workspace_id: "other-owner",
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

test("a delayed rename cannot undo an acknowledged revert", async () => {
  const page = await pageFixture();
  const current = await caller.pages.getById({ id: page.id });
  if (!current) throw new Error("Missing page");
  const rename = {
    expected_updated_at: current.updated_at,
    id: page.id,
    title: "Temporary",
  };
  const renamed = await caller.pages.updateTitle(rename);
  await caller.pages.updateTitle({
    expected_updated_at: renamed.updated_at,
    id: page.id,
    title: current.title,
  });
  await expect(caller.pages.updateTitle(rename)).rejects.toMatchObject({
    code: "CONFLICT",
  });
  expect((await caller.pages.getById({ id: page.id }))?.title).toBe(
    current.title,
  );
});

test("a saved date transfers its shared content once and verifies the revision before editing", async () => {
  const documentId = randomUUID();
  await db
    .insert(schema.Document)
    .values({ id: documentId, user_id: owner, workspace_id: owner });
  await db.insert(schema.JournalEntry).values({
    date,
    document_id: documentId,
    user_id: owner,
    workspace_id: owner,
  });
  await db.insert(schema.BlockNode).values({
    data: { content: "Saved writing", type: "paragraph" },
    document_id: documentId,
    id: randomUUID(),
    user_id: owner,
    workspace_id: owner,
  });
  const page = await caller.journal.getEntries({
    cursor: "2026-10-02",
    limit: 1,
  });
  const entry = page.timeline[0];
  expect(entry).not.toHaveProperty("blocks");
  if (!entry || !("initial" in entry) || !entry.initial)
    throw new Error("Missing saved state");
  const initial = entry.initial;
  expect(initial).toMatchObject({
    documentId,
    guardedRevision: 0,
    revision: 0,
    state: expect.any(String),
  });
  queries.length = 0;
  const timeline = await caller.journal.getTimeline({
    cursor: new Date(`${date}T12:00:00`).getTime(),
    limit: 2,
  });
  expect(timeline.timeline).toEqual([entry, { date: "2026-09-30" }]);
  expect(queries).toHaveLength(1);
  queries.length = 0;
  const confirmed = await caller.journal.open({
    date,
    known: { documentId, revision: initial.revision },
    protocol: documentProtocol,
  });
  expect(confirmed).toEqual({ ...initial, persisted: true, state: null });
  expect(queries).toHaveLength(1);
  expect(queries[0]).not.toContain('"state"');
  expect(await db.select().from(schema.JournalReservation)).toHaveLength(0);
});
