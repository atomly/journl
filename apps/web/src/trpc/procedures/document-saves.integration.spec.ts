import { randomUUID } from "node:crypto";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { eq } from "@acme/db";
import * as schema from "@acme/db/schema";
import { initTRPC } from "@trpc/server";
import { beforeEach, expect, test, vi } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";
import { pageRevisionChannel } from "../shared/page-revisions";
import type { TRPCContext } from "../trpc";
import { journalRouter } from "./journal";
import {
  beginJournalWrite,
  commitJournalWrite,
  journalCollaborationRouter,
} from "./journal-collaboration";
import {
  beginCollaborativeWrite,
  commitPageCollaboration,
  pageCollaborationRouter,
} from "./page-collaboration";
import { pagesRouter } from "./pages";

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

const { db, client, url } = createPostgresFixture(
  Object.fromEntries(
    Object.entries(schema).filter(
      ([name]) =>
        name.startsWith("Explore") ||
        [
          "user",
          "Document",
          "DocumentEmbeddingOutbox",
          "Page",
          "PageCollaboration",
          "PageCollaborationCommit",
          "PageCollaborator",
          "Folder",
          "TreeNode",
          "TreeEdge",
          "JournalEntry",
          "JournalCollaboration",
          "JournalCollaborationCommit",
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
    collaboration: initTRPC
      .context<TRPCContext>()
      .create()
      .router(pageCollaborationRouter),
    journal: initTRPC.context<TRPCContext>().create().router(journalRouter),
    journalCollaboration: initTRPC
      .context<TRPCContext>()
      .create()
      .router(journalCollaborationRouter),
    pages: initTRPC.context<TRPCContext>().create().router(pagesRouter),
  })
  .createCaller({ db, session: { user: { id: owner } } } as TRPCContext);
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
});

test("real Entries pagination isolates ambiguous sibling ordering without rewriting saved rows", async () => {
  const docs = [randomUUID(), randomUUID(), randomUUID()];
  for (const [index, documentId] of docs.entries()) {
    await db.insert(schema.Document).values({ id: documentId, user_id: owner });
    await db.insert(schema.JournalEntry).values({
      date: `2020-01-${31 - index}`,
      document_id: documentId,
      user_id: owner,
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
        },
        {
          document_id: documentId,
          from_id: blocks[0] as string,
          to_id: blocks[2] as string,
          type: "sibling",
          user_id: owner,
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
    blocks: expect.any(Array),
    date: "2020-01-29",
  });
  expect(third.nextPage).toBeNull();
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
    .values({ user_id: owner })
    .returning();
  if (!document) throw new Error("Document fixture missing");
  const [page] = await db
    .insert(schema.Page)
    .values({ document_id: document.id, title: "Before", user_id: owner })
    .returning();
  if (!page) throw new Error("Page fixture missing");
  const [node] = await db
    .insert(schema.TreeNode)
    .values({
      node_type: "page",
      page_id: page.id,
      user_id: owner,
    })
    .returning();
  if (!node) throw new Error("Page tree node fixture missing");
  await db.insert(schema.TreeEdge).values({ node_id: node.id, user_id: owner });
  return page;
}

function oneWinner(results: PromiseSettledResult<unknown>[]) {
  expect(
    results.filter((result) => result.status === "fulfilled"),
  ).toHaveLength(1);
  expect(results.find((result) => result.status === "rejected")).toMatchObject({
    reason: { code: "CONFLICT" },
  });
}

test("simultaneous page saves from one version commit exactly one complete change", async () => {
  const page = await pageFixture();
  const block = randomUUID();
  const input = {
    document_id: page.document_id,
    expected_updated_at: page.updated_at,
  };
  oneWinner(
    await Promise.allSettled(
      ["first", "second"].map((text) =>
        caller.pages.saveTransactions({
          ...input,
          title: text,
          transactions: changes(block, text),
        }),
      ),
    ),
  );
  const [saved] = await db
    .select()
    .from(schema.Page)
    .where(eq(schema.Page.id, page.id));
  const [savedBlock] = await db
    .select()
    .from(schema.BlockNode)
    .where(eq(schema.BlockNode.id, block));
  expect(savedBlock?.data).toMatchObject({ content: [{ text: saved?.title }] });
  expect(saved?.updated_at).not.toBe(page.updated_at);
});

test("simultaneous first journal saves create one document and reject the stale creator", async () => {
  const input = { date, document_id: null, expected_updated_at: null };
  oneWinner(
    await Promise.allSettled(
      ["first", "second"].map((text) =>
        caller.journal.saveTransactions({
          ...input,
          transactions: changes(randomUUID(), text),
        }),
      ),
    ),
  );
  expect(await db.select().from(schema.Document)).toHaveLength(1);
  expect(await db.select().from(schema.JournalEntry)).toHaveLength(1);
  expect(await db.select().from(schema.BlockNode)).toHaveLength(1);
});

test("simultaneous existing journal saves reject the stale writer", async () => {
  const saved = await caller.journal.saveTransactions({
    date,
    document_id: null,
    expected_updated_at: null,
    transactions: [],
  });
  oneWinner(
    await Promise.allSettled(
      ["first", "second"].map((text) =>
        caller.journal.saveTransactions({
          date,
          document_id: saved.document_id,
          expected_updated_at: saved.updated_at,
          transactions: changes(randomUUID(), text),
        }),
      ),
    ),
  );
  expect(await db.select().from(schema.BlockNode)).toHaveLength(1);
});

test("replaying a lost page response never inserts the same edge twice", async () => {
  const page = await pageFixture();
  const first = randomUUID();
  const second = randomUUID();
  const input = {
    document_id: page.document_id,
    expected_updated_at: page.updated_at,
    transactions: [
      ...changes(first, "first"),
      ...changes(second, "second"),
      {
        args: { from_id: first, to_id: second, type: "sibling" as const },
        type: "edge_insert" as const,
      },
    ],
  };
  await caller.pages.saveTransactions(input);
  await expect(caller.pages.saveTransactions(input)).rejects.toMatchObject({
    code: "CONFLICT",
  });
  expect(await db.select().from(schema.BlockEdge)).toHaveLength(1);
});

test("replaying a lost journal creation response cannot create or apply it twice", async () => {
  const input = {
    date,
    document_id: null,
    expected_updated_at: null,
    transactions: changes(randomUUID(), "first"),
  };
  await caller.journal.saveTransactions(input);
  await expect(caller.journal.saveTransactions(input)).rejects.toMatchObject({
    code: "CONFLICT",
  });
  expect(await db.select().from(schema.Document)).toHaveLength(1);
  expect(await db.select().from(schema.BlockNode)).toHaveLength(1);
});

test("a stale title save cannot overwrite newer page writing", async () => {
  const page = await pageFixture();
  await caller.pages.saveTransactions({
    document_id: page.document_id,
    expected_updated_at: page.updated_at,
    title: "New title",
    transactions: [],
  });
  await expect(
    caller.pages.updateTitle({
      expected_updated_at: page.updated_at,
      id: page.id,
      title: "Stale title",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  const [saved] = await db
    .select()
    .from(schema.Page)
    .where(eq(schema.Page.id, page.id));
  expect(saved?.title).toBe("New title");
});

test("requests without a version fail before touching the database", async () => {
  const page = await pageFixture();
  await expect(
    caller.pages.saveTransactions({
      document_id: page.document_id,
      transactions: [],
    } as never),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await expect(
    caller.journal.saveTransactions({
      date,
      document_id: null,
      transactions: [],
    } as never),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(await db.select().from(schema.BlockNode)).toHaveLength(0);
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
  await caller.pages.saveTransactions({
    document_id: page.document_id,
    expected_updated_at: page.updated_at,
    transactions: [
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
    ],
  });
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

test("unsupported content is rejected at the save boundary without changing blocks or version", async () => {
  const page = await pageFixture();
  for (const data of [
    { content: "Keep raw writing", props: {}, type: "unknown-plugin-block" },
    {
      content: "Writing",
      props: { unknownPluginProperty: "Do not strip" },
      type: "paragraph",
    },
    { content: { malformed: "Do not drop" }, props: {}, type: "paragraph" },
  ]) {
    await expect(
      caller.pages.saveTransactions({
        document_id: page.document_id,
        expected_updated_at: page.updated_at,
        transactions: [
          {
            args: { data, id: randomUUID(), parent_id: null },
            type: "block_upsert",
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  }
  expect(await db.select().from(schema.BlockNode)).toHaveLength(0);
  const [unchanged] = await db
    .select()
    .from(schema.Page)
    .where(eq(schema.Page.id, page.id));
  expect(unchanged?.updated_at).toBe(page.updated_at);
});

test("Tiptap save adapter retains a moved child when its former parent is removed", async () => {
  const { applyDocumentOperations, parseBlock } = await import(
    "@acme/document"
  );
  const { documentSaveTransactions } = await import(
    "~/components/editor/document-save-adapter"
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
  const first = await caller.pages.saveTransactions({
    document_id: page.document_id,
    expected_updated_at: page.updated_at,
    transactions: documentSaveTransactions([], before),
  });
  const after = applyDocumentOperations(before, [
    { afterId: sibling, id: child, parentId: null, type: "move" },
    { id: parent, type: "remove" },
  ]);
  await caller.pages.saveTransactions({
    document_id: page.document_id,
    expected_updated_at: first.updatedAt,
    transactions: documentSaveTransactions(before, after),
  });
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
  const saved = await caller.journal.saveTransactions({
    date,
    document_id: null,
    expected_updated_at: null,
    transactions: [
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
    ],
  });
  const originalNodes = await db.select().from(schema.BlockNode);
  const originalEdges = await db.select().from(schema.BlockEdge);
  const moved = await caller.journal.convertToPage({
    date,
    documentId: saved.document_id,
    expectedUpdatedAt: saved.updated_at,
    title: "Moved writing",
  });
  expect(moved.page.document_id).toBe(saved.document_id);
  expect(moved.entry.document_id).not.toBe(saved.document_id);
  expect(
    await db
      .select()
      .from(schema.BlockNode)
      .where(eq(schema.BlockNode.document_id, saved.document_id)),
  ).toEqual(expect.arrayContaining(originalNodes));
  expect(
    await db
      .select()
      .from(schema.BlockEdge)
      .where(eq(schema.BlockEdge.document_id, saved.document_id)),
  ).toEqual(originalEdges);
  expect(moved.entry.blocks[0]).toMatchObject({
    props: { documentId: saved.document_id, url: `/pages/${moved.page.id}` },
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
  expect(refs[0]?.target_document_id).toBe(saved.document_id);
  await expect(
    caller.journal.convertToPage({
      date,
      documentId: saved.document_id,
      expectedUpdatedAt: saved.updated_at,
      title: "Duplicate",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await db.select().from(schema.Page)).toHaveLength(1);
});

test("stale and foreign journal conversions cannot create a page or overwrite the entry", async () => {
  const saved = await caller.journal.saveTransactions({
    date,
    document_id: null,
    expected_updated_at: null,
    transactions: changes(randomUUID(), "Original"),
  });
  await db.insert(schema.user).values({
    email: "other@example.invalid",
    id: "other-owner",
    name: "Other",
  });
  const [foreign] = await db
    .insert(schema.Document)
    .values({ user_id: "other-owner" })
    .returning();
  if (!foreign) throw new Error("Missing foreign document");
  await db
    .insert(schema.JournalEntry)
    .values({ date, document_id: foreign.id, user_id: "other-owner" });
  await expect(
    caller.journal.convertToPage({
      date,
      documentId: foreign.id,
      expectedUpdatedAt: saved.updated_at,
      title: "Foreign",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(
    caller.journal.convertToPage({
      date,
      documentId: saved.document_id,
      expectedUpdatedAt: "old-version",
      title: "Stale",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await db.select().from(schema.Page)).toHaveLength(0);
  expect(await db.select().from(schema.Document)).toHaveLength(2);
  expect(await caller.journal.getByDate({ date })).toMatchObject({
    document_id: saved.document_id,
  });
});

async function collaborationFixture(third?: string) {
  const [document] = await db
    .insert(schema.Document)
    .values({ user_id: owner })
    .returning();
  if (!document) throw new Error("Missing fixture document");
  const [page] = await db
    .insert(schema.Page)
    .values({
      document_id: document.id,
      title: "Collaboration fixture",
      user_id: owner,
    })
    .returning();
  if (!page) throw new Error("Missing fixture page");
  const target = randomUUID();
  const other = randomUUID();
  await caller.pages.saveTransactions({
    document_id: document.id,
    expected_updated_at: page.updated_at,
    transactions: [
      ...changes(target, "Original"),
      ...changes(other, "Other"),
      {
        args: { from_id: target, to_id: other, type: "sibling" },
        type: "edge_insert",
      },
      ...(third
        ? [
            ...changes(third, "Untouched"),
            {
              args: { from_id: other, to_id: third, type: "sibling" as const },
              type: "edge_insert" as const,
            },
          ]
        : []),
    ],
  });

  const input = { pageId: page.id, protocol: 1 };
  await caller.collaboration.enable(input);
  const initial = await caller.collaboration.sync({ ...input, revision: -1 });
  if (!initial.update) throw new Error("Missing initial update");
  const seed = Buffer.from(initial.update, "base64");
  return { document, initial, input, other, page, seed, target };
}

test("a durable agent commit protects its target while an older edit to a different block still saves", async () => {
  const { document, initial, input, other, page, seed, target } =
    await collaborationFixture();
  const first = createCollaborativeDocument({ update: seed });
  const second = createCollaborativeDocument({ update: seed });
  const stale = createCollaborativeDocument({ update: seed });
  try {
    const agent = {
      ...input,
      action: {
        expected: JSON.stringify(first.blocks()[0]),
        kind: "agent" as const,
        target,
      },
      id: randomUUID(),
    };
    const receipt = await caller.collaboration.commit(agent);
    expect(await caller.collaboration.commit(agent)).toEqual(receipt);

    async function editFrom(
      replica: typeof first,
      id: string,
      content: string,
    ) {
      const update = replica.edit([
        { data: { content, type: "paragraph" }, id, type: "update" },
      ]);
      if (!update) throw new Error("Missing local edit");
      return caller.collaboration.commit({
        ...input,
        action: {
          base: initial.revision,
          kind: "human",
          update: Buffer.from(update).toString("base64"),
        },
        id: randomUUID(),
      });
    }

    await expect(
      editFrom(second, other, "Other human edit"),
    ).resolves.toMatchObject({ revision: 2 });
    await expect(
      editFrom(stale, target, "My late draft"),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(stale.blocks()[0]).toMatchObject({
      content: [{ text: "My late draft" }],
      id: target,
    });
    const saved = await caller.pages.getById({ id: page.id });
    expect(saved?.blocks).toMatchObject([
      { content: [{ text: "Rewritten by the scripted agent." }], id: target },
      { content: [{ text: "Other human edit" }], id: other },
    ]);
    if (!saved) throw new Error("Missing saved page");
    await expect(
      caller.pages.saveTransactions({
        document_id: document.id,
        expected_updated_at: saved.updated_at,
        transactions: changes(target, "Legacy overwrite"),
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await caller.collaboration.commit({
      ...input,
      action: { commitId: agent.id, kind: "undo" },
      id: randomUUID(),
    });
    expect((await caller.pages.getById({ id: page.id }))?.blocks).toMatchObject(
      [
        { content: [{ text: "Original" }], id: target },
        { content: [{ text: "Other human edit" }], id: other },
      ],
    );
  } finally {
    first.destroy();
    second.destroy();
    stale.destroy();
  }
});

test.each(["move first", "text first"] as const)(
  "a block move and typing in the same block both persist (%s)",
  async (order) => {
    const { initial, input, other, page, seed, target } =
      await collaborationFixture();
    const mover = createCollaborativeDocument({ update: seed });
    const writer = createCollaborativeDocument({ update: seed });
    try {
      const move = mover.edit([
        { afterId: other, id: target, parentId: null, type: "move" },
      ]);
      const typing = writer.edit([
        {
          data: { content: "Newer writing", type: "paragraph" },
          id: target,
          type: "update",
        },
      ]);
      if (!move || !typing) throw new Error("Missing local updates");
      const commit = (update: Uint8Array) =>
        caller.collaboration.commit({
          ...input,
          action: {
            base: initial.revision,
            kind: "human",
            update: Buffer.from(update).toString("base64"),
          },
          id: randomUUID(),
        });
      const commits = order === "move first" ? [move, typing] : [typing, move];
      const receipts = [];
      for (const update of commits) receipts.push(await commit(update));
      expect(receipts[0]).toMatchObject({ appliedAsSent: true });
      expect(receipts[1]).not.toHaveProperty("appliedAsSent", true);
      const expected = [
        { content: [{ text: "Other" }], id: other },
        { content: [{ text: "Newer writing" }], id: target },
      ];
      expect(
        (await caller.pages.getById({ id: page.id }))?.blocks,
      ).toMatchObject(expected);
      for (const replica of [mover, writer]) {
        const result = await caller.collaboration.sync({
          ...input,
          revision: initial.revision,
          vector: Buffer.from(replica.stateVector()).toString("base64"),
        });
        expect(result.guardedRevision).toBeGreaterThan(initial.revision);
        if (!result.update) throw new Error("Missing merged update");
        replica.applyUpdate(Buffer.from(result.update, "base64"));
        expect(replica.blocks()).toMatchObject(expected);
      }
    } finally {
      mover.destroy();
      writer.destroy();
    }
  },
);

test.each([
  ["heading", "structure first"],
  ["heading", "text first"],
  ["move", "structure first"],
  ["move", "text first"],
] as const)(
  "a concurrent %s and disjoint text edit merge (%s)",
  async (kind, order) => {
    const untouched = randomUUID();
    const { initial, input, other, page, seed, target } =
      await collaborationFixture(untouched);
    const first = createCollaborativeDocument({ update: seed });
    const second = createCollaborativeDocument({ update: seed });
    try {
      const structure = first.edit([
        kind === "heading"
          ? {
              data: {
                content: "Original",
                props: { level: 2 },
                type: "heading",
              },
              id: target,
              type: "update",
            }
          : { afterId: other, id: target, parentId: null, type: "move" },
      ]);
      const text = second.edit([
        {
          data: { content: "Disjoint text", type: "paragraph" },
          id: untouched,
          type: "update",
        },
      ]);
      if (!structure || !text) throw new Error("Missing changes");
      const commit = (update: Uint8Array) =>
        caller.collaboration.commit({
          ...input,
          action: {
            base: initial.revision,
            kind: "human",
            update: Buffer.from(update).toString("base64"),
          },
          id: randomUUID(),
        });
      const writes =
        order === "structure first" ? [structure, text] : [text, structure];
      for (const write of writes) await commit(write);
      const saved = (await caller.pages.getById({ id: page.id }))?.blocks;
      expect(saved?.map((block) => block.id)).toEqual(
        kind === "move"
          ? [other, target, untouched]
          : [target, other, untouched],
      );
      expect(saved?.find((block) => block.id === untouched)).toMatchObject({
        content: [{ text: "Disjoint text" }],
      });
      expect(saved?.find((block) => block.id === target)).toMatchObject({
        content: [{ text: "Original" }],
        type: kind === "heading" ? "heading" : "paragraph",
      });
    } finally {
      first.destroy();
      second.destroy();
    }
  },
);

test("a terminated PostgreSQL listener reports the disconnect and can be reopened", async () => {
  vi.stubEnv("POSTGRES_URL", url);
  vi.stubEnv("POSTGRES_LISTEN_URL", url);
  vi.stubEnv("POSTGRES_SSL_MODE", "disable");
  const terminateListener = () => client<{ terminated: boolean }[]>`
    select pg_terminate_backend(pid) as terminated
    from pg_stat_activity
    where datname = current_database()
      and application_name = 'journl_collaboration_listener'
  `;
  try {
    const { listenForNotifications } = await import("@acme/db/client");
    const received: string[] = [];
    const receive = (payload: string) => received.push(payload);
    const disconnected = vi.fn();
    const listener = listenForNotifications(
      pageRevisionChannel,
      receive,
      disconnected,
    );
    expect(listener).toBeDefined();
    await listener;
    expect(await terminateListener()).toEqual([{ terminated: true }]);
    await expect.poll(() => disconnected.mock.calls.length).toBe(1);

    await listenForNotifications(pageRevisionChannel, receive, () => {});
    const payload = randomUUID();
    await client.notify(pageRevisionChannel, payload);
    await expect.poll(() => received).toEqual([payload]);
  } finally {
    await terminateListener();
    vi.unstubAllEnvs();
  }
});

test("a reserved server write commits real blocks once and can be undone", async () => {
  const { document, initial, input, page, target } =
    await collaborationFixture();
  const ctx = { db, session: { user: { id: owner } } } as TRPCContext;
  const id = randomUUID();
  const heading = randomUUID();
  const next = randomUUID();
  expect(
    await beginCollaborativeWrite(ctx, page.id, id, initial.revision),
  ).toMatchObject([{ id: target }, expect.anything()]);
  await expect(
    beginCollaborativeWrite(ctx, page.id, id, initial.revision),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  const request = {
    ...input,
    action: {
      kind: "generated" as const,
      operations: [
        {
          afterId: target,
          block: {
            content: "Agent heading",
            id: heading,
            props: { level: 2 as const },
            type: "heading" as const,
          },
          parentId: null,
          type: "insert" as const,
        },
        {
          afterId: heading,
          block: {
            content: "Agent paragraph",
            id: next,
            type: "paragraph" as const,
          },
          parentId: null,
          type: "insert" as const,
        },
      ],
      revision: initial.revision,
    },
    id,
  };
  const received: string[] = [];
  const listener = await client.listen(pageRevisionChannel, (pageId) => {
    received.push(pageId);
  });
  const result = { changed: true, revision: 1 };
  try {
    await expect(commitPageCollaboration(ctx, request)).resolves.toEqual(
      result,
    );
    await expect(commitPageCollaboration(ctx, request)).resolves.toEqual(
      result,
    );
    // Wait for a later notification so the duplicate assertion is independent of timing.
    const barrier = randomUUID();
    await client.notify(pageRevisionChannel, barrier);
    await expect.poll(() => received).toEqual([page.id, barrier]);
  } finally {
    await listener.unlisten();
  }
  await expect(
    caller.collaboration.agentResult({ ...input, id }),
  ).resolves.toEqual(result);
  expect((await caller.pages.getById({ id: page.id }))?.blocks).toMatchObject([
    { id: target },
    { id: heading, type: "heading" },
    { id: next },
    expect.anything(),
  ]);
  const afterEdit = await caller.pages.getById({ id: page.id });
  if (!afterEdit) throw new Error("Page missing after edit");
  await expect(
    caller.pages.updateTitle({
      expected_updated_at: afterEdit.updated_at,
      id: page.id,
      title: "Renamed after the agent wrote",
    }),
  ).resolves.toMatchObject({ title: "Renamed after the agent wrote" });
  await expect(
    caller.pages.updateTitle({
      expected_updated_at: page.updated_at,
      id: page.id,
      title: "Stale title",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await caller.collaboration.commit({
    ...input,
    action: { commitId: id, kind: "undo" },
    id: randomUUID(),
  });
  const saved = await caller.pages.getById({ id: page.id });
  expect(saved?.document_id).toBe(document.id);
  expect(saved?.blocks).toHaveLength(2);
  expect(saved?.title).toBe("Renamed after the agent wrote");
  const outbox = await db
    .select()
    .from(schema.DocumentEmbeddingOutbox)
    .where(eq(schema.DocumentEmbeddingOutbox.document_id, document.id));
  expect(outbox).toHaveLength(1);
  expect(outbox[0]).toMatchObject({
    dispatched_at: null,
    document_updated_at: saved?.updated_at,
  });
});

test.each(["generate", "undo"])(
  "a late edit survives a disjoint agent %s but cannot overwrite its target",
  async (kind) => {
    const { initial, input, other, page, target } =
      await collaborationFixture();
    const ctx = { db, session: { user: { id: owner } } } as TRPCContext;
    const id = randomUUID();
    await beginCollaborativeWrite(ctx, page.id, id, initial.revision);
    await commitPageCollaboration(ctx, {
      ...input,
      action: {
        kind: "generated",
        operations: [
          {
            data: { content: "Generated", type: "paragraph" },
            id: target,
            type: "update",
          },
        ],
        revision: initial.revision,
      },
      id,
    });
    const undo = kind === "undo";
    const base = undo
      ? await caller.collaboration.sync({ ...input, revision: -1 })
      : initial;
    if (undo)
      await caller.collaboration.commit({
        ...input,
        action: { commitId: id, kind: "undo" },
        id: randomUUID(),
      });
    const late = async (block: string) => {
      if (!base.update) throw new Error("Missing replica");
      const doc = createCollaborativeDocument({
        update: Buffer.from(base.update, "base64"),
      });
      try {
        const delta = doc.edit([
          {
            data: { content: "Typed", type: "paragraph" },
            id: block,
            type: "update",
          },
        ]);
        if (!delta) throw new Error("Missing edit");
        return caller.collaboration.commit({
          ...input,
          action: {
            base: base.revision,
            kind: "human",
            update: Buffer.from(delta).toString("base64"),
          },
          id: randomUUID(),
        });
      } finally {
        doc.destroy();
      }
    };
    await late(other);
    await expect(late(target)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await caller.pages.getById({ id: page.id }))?.blocks).toMatchObject(
      [
        { content: [{ text: undo ? "Original" : "Generated" }], id: target },
        { content: [{ text: "Typed" }], id: other },
      ],
    );
  },
);

test("an older reserved writer cannot replace a newer saved paragraph", async () => {
  const { page, input, initial, target, seed } = await collaborationFixture();
  const ctx = { db, session: { user: { id: owner } } } as TRPCContext;
  const id = randomUUID();
  await beginCollaborativeWrite(ctx, page.id, id, initial.revision);
  const local = createCollaborativeDocument({ update: seed });
  try {
    const bytes = local.edit([
      {
        data: { content: "Human edit", type: "paragraph" },
        id: target,
        type: "update",
      },
    ]);
    if (!bytes) throw new Error("Missing update");
    await caller.collaboration.commit({
      ...input,
      action: {
        base: initial.revision,
        kind: "human",
        update: Buffer.from(bytes).toString("base64"),
      },
      id: randomUUID(),
    });
    await expect(
      commitPageCollaboration(ctx, {
        ...input,
        action: {
          kind: "generated",
          operations: [{ id: target, type: "remove" }],
          revision: initial.revision,
        },
        id,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(
      (await caller.pages.getById({ id: page.id }))?.blocks?.[0],
    ).toMatchObject({ content: [{ text: "Human edit" }], id: target });
  } finally {
    local.destroy();
  }
});

test("clearing a page leaves one server-owned editable block", async () => {
  const { initial, input, other, page, target } = await collaborationFixture();
  const ctx = { db, session: { user: { id: owner } } } as TRPCContext;
  const id = randomUUID();
  await beginCollaborativeWrite(ctx, page.id, id, initial.revision);
  await commitPageCollaboration(ctx, {
    ...input,
    action: {
      kind: "generated",
      operations: [
        { id: target, type: "remove" },
        { id: other, type: "remove" },
      ],
      revision: initial.revision,
    },
    id,
  });
  const saved = await caller.pages.getById({ id: page.id });
  expect(saved?.blocks).toEqual([
    expect.objectContaining({ id: expect.any(String), type: "paragraph" }),
  ]);
  expect([target, other]).not.toContain(saved?.blocks?.[0]?.id);
  await caller.collaboration.commit({
    ...input,
    action: { commitId: id, kind: "undo" },
    id: randomUUID(),
  });
  expect(
    (await caller.pages.getById({ id: page.id }))?.blocks?.map(
      (block) => block.id,
    ),
  ).toEqual([target, other]);
});

test("two journal sessions share the first block and repeated commits project one entry", async () => {
  const journal = caller.journalCollaboration;
  const [one, two] = await Promise.all([
    journal.open({ date }),
    journal.open({ date }),
  ]);
  expect(await caller.journal.getByDate({ date })).toEqual({ date });
  function insert({ sessionId, snapshot }: typeof one, content: string) {
    const doc = createCollaborativeDocument({
      update: Buffer.from(snapshot.update, "base64"),
    });
    try {
      const update = doc.edit([
        {
          afterId: doc.blocks()[0]?.id ?? null,
          block: { content, id: randomUUID(), type: "paragraph" },
          parentId: null,
          type: "insert",
        },
      ]);
      if (!update) throw new Error("Missing journal update");
      return {
        base: snapshot.revision,
        date,
        id: randomUUID(),
        sessionId,
        update: Buffer.from(update).toString("base64"),
      };
    } finally {
      doc.destroy();
    }
  }
  const left = insert(one, "Left insert");
  const right = insert(two, "Right insert");
  const receipts = await Promise.all([
    journal.commit(left),
    journal.commit(right),
  ]);
  const [first, merged] = [...receipts].sort((a, b) => a.revision - b.revision);
  expect(first).toMatchObject({ appliedAsSent: true, revision: 1 });
  expect(merged?.revision).toBe(2);
  expect(merged).not.toHaveProperty("appliedAsSent", true);
  const replay = await journal.commit(left);
  expect(replay.revision).toBe(receipts[0]?.revision);
  expect(replay).not.toHaveProperty("appliedAsSent", true);
  const saved = await caller.journal.getByDate({ date });
  if (!("document_id" in saved)) throw new Error("Missing saved journal entry");
  expect(saved.document_id).toBe(one.documentId);
  expect(saved.blocks).toHaveLength(3);
  for (const text of ["Left insert", "Right insert"]) {
    expect(saved.blocks).toContainEqual(
      expect.objectContaining({ content: [expect.objectContaining({ text })] }),
    );
  }
  const { snapshot } = await journal.open({ date });
  const reopened = createCollaborativeDocument({
    update: Buffer.from(snapshot.update, "base64"),
  });
  try {
    expect(snapshot.revision).toBe(2);
    expect(saved.blocks).toMatchObject(reopened.blocks());
  } finally {
    reopened.destroy();
  }
  expect(
    await journal.sync({ date, revision: 2, sessionId: one.sessionId }),
  ).toMatchObject({
    revision: 2,
    update: null,
  });
  await expect(
    caller.journal.saveTransactions({
      date,
      document_id: one.documentId,
      expected_updated_at: saved.updated_at,
      transactions: [],
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
});

test("journal generation racing a human preserves both independent writes and refuses a stale rewrite", async () => {
  const ctx = { db, session: { user: { id: owner } } } as TRPCContext;
  const journal = caller.journalCollaboration;
  const { sessionId } = await journal.open({ date });
  const target = { date, sessionId };
  await db.insert(schema.user).values({
    email: "other@example.invalid",
    id: "another-owner",
    name: "Other owner",
  });
  const agent = { ...target, base: 0, id: randomUUID() };
  await expect(
    beginJournalWrite(
      { ...ctx, session: { user: { id: "another-owner" } } } as TRPCContext,
      agent,
    ),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  const [first] = await beginJournalWrite(ctx, agent);
  if (!first) throw new Error("Missing empty paragraph");
  const second = randomUUID();
  const initial = await journal.sync({ ...target, revision: -1 });
  if (!initial.update) throw new Error("Missing journal baseline");
  const local = createCollaborativeDocument({
    update: Buffer.from(initial.update, "base64"),
  });
  try {
    const update = local.edit([
      {
        afterId: first.id,
        block: { content: "Human writing", id: second, type: "paragraph" },
        parentId: null,
        type: "insert",
      },
    ]);
    if (!update) throw new Error("Missing local edit");
    await journal.commit({
      ...target,
      base: 0,
      id: randomUUID(),
      update: Buffer.from(update).toString("base64"),
    });
  } finally {
    local.destroy();
  }
  const operations = [
    {
      data: { content: "Agent writing", type: "paragraph" as const },
      id: first.id,
      type: "update" as const,
    },
  ];
  await expect(
    commitJournalWrite(ctx, { ...agent, operations }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await journal.agentResult({ ...target, id: agent.id })).toBeNull();
  const current = await journal.sync({ ...target, revision: -1 });
  if (!current.update) throw new Error("Missing saved journal");
  const baseline = Buffer.from(current.update, "base64");
  const fresh = { ...target, base: current.revision, id: randomUUID() };
  await beginJournalWrite(ctx, fresh);
  const receipt = await commitJournalWrite(ctx, { ...fresh, operations });
  expect(receipt).toMatchObject({ changed: true, revision: 2 });
  expect(await journal.agentResult({ ...target, id: fresh.id })).toEqual({
    changed: true,
    revision: 2,
  });
  expect(await commitJournalWrite(ctx, { ...fresh, operations })).toEqual(
    receipt,
  );
  async function lateEdit(id: string) {
    const replica = createCollaborativeDocument({ update: baseline });
    try {
      const bytes = replica.edit([
        {
          data: { content: "Later human writing", type: "paragraph" },
          id,
          type: "update",
        },
      ]);
      if (!bytes) throw new Error("Missing late edit");
      return await journal.commit({
        ...target,
        base: current.revision,
        id: randomUUID(),
        update: Buffer.from(bytes).toString("base64"),
      });
    } finally {
      replica.destroy();
    }
  }
  await expect(lateEdit(second)).resolves.toMatchObject({ revision: 3 });
  await expect(lateEdit(first.id)).rejects.toMatchObject({ code: "CONFLICT" });
  const saved = await caller.journal.getByDate({ date });
  expect(saved).toMatchObject({
    blocks: [
      { content: [{ text: "Agent writing" }], id: first.id },
      { content: [{ text: "Later human writing" }], id: second },
    ],
  });
});

test("an unchanged AI response on an empty date records the result without creating an entry", async () => {
  const ctx = { db, session: { user: { id: owner } } } as TRPCContext;
  const { sessionId } = await caller.journalCollaboration.open({ date });
  const run = { base: 0, date, id: randomUUID(), sessionId };
  await beginJournalWrite(ctx, run);
  await expect(beginJournalWrite(ctx, run)).rejects.toMatchObject({
    code: "CONFLICT",
  });
  await expect(
    commitJournalWrite(ctx, { ...run, operations: [] }),
  ).resolves.toMatchObject({ changed: false });
  expect(await caller.journal.getByDate({ date })).toEqual({ date });
});

test("a delayed rename cannot undo an acknowledged revert", async () => {
  const page = await pageFixture();
  await caller.collaboration.enable({ pageId: page.id, protocol: 1 });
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
