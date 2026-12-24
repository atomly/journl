import type { DocumentSnapshot } from "@acme/better-editor/collaboration/document-transport";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import type { DocumentBlock } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { beforeEach, expect, test, vi } from "vitest";
import { documentProtocol } from "~/documents/protocol";
import { createPostgresFixture } from "~/testing/postgres";
import { documentRouter } from "~/trpc/procedures/document";
import { journalRouter } from "~/trpc/procedures/journal";
import { pagesRouter } from "~/trpc/procedures/pages";
import { referenceEmbedProcedures } from "~/trpc/procedures/reference-embed-procedures";
import { referenceNeighborsProcedures } from "~/trpc/procedures/reference-neighbors-procedures";
import { referenceSearchProcedures } from "~/trpc/procedures/reference-search-procedures";
import { treeRouter } from "~/trpc/procedures/tree";
import { orderedChildren } from "~/trpc/procedures/tree-helpers";
import { workspaceRouter } from "~/trpc/procedures/workspace";
import { createTRPCRouter, type TRPCContext } from "~/trpc/trpc";
import { moveSubtree } from "./move";
import { openWorkspaces } from "./server";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("~/env", () => ({ env: { PUBLIC_WEB_URL: "https://journl.example" } }));
vi.mock("~/usage/guards", () => ({ checkUsageQuota: vi.fn() }));
vi.mock("~/explore/dispatch", () => ({ dispatchExploreRefresh: vi.fn() }));
vi.mock("~/workflows/folder-deletion-outbox", () => ({
  recoverFolderDeletionOutbox: vi.fn(),
}));
vi.mock("~/workflows/document-embedding", () => ({
  startDocumentEmbedding: vi.fn(),
}));
const { db, client } = createPostgresFixture(schema);
const router = createTRPCRouter({
  document: documentRouter,
  journal: journalRouter,
  pages: pagesRouter,
  references: {
    ...referenceEmbedProcedures,
    ...referenceNeighborsProcedures,
    ...referenceSearchProcedures,
  },
  tree: treeRouter,
  workspace: workspaceRouter,
});
/** The workspace that each account starts with. */
const homes = { pat: crypto.randomUUID(), sam: crypto.randomUUID() };
function caller(workspaceId: string, account = "sam") {
  return router.createCaller({
    db,
    headers: new Headers(),
    session: { user: { id: account } },
    workspaceId,
  } as TRPCContext);
}
const personal = caller(homes.sam);
const destination = { parent_node_id: null };
async function createWork() {
  return personal.workspace.create({ icon: "BriefcaseBusiness", name: "Work" });
}
beforeEach(async () => {
  await client.unsafe('TRUNCATE "user" CASCADE');
  await db.insert(schema.user).values(
    ["sam", "pat"].map((id) => ({
      email: `${id}@example.org`,
      id,
      name: id,
    })),
  );
  for (const [owner_id, id] of Object.entries(homes))
    await createWorkspace(db, {
      icon: "House",
      id,
      name: "Personal",
      owner_id,
    });
});
test("order belongs to the account and the last workspace cannot be deleted", async () => {
  const work = await createWork();
  await personal.workspace.reorder({ ids: [work.id, homes.sam] });
  expect((await personal.workspace.list()).map((item) => item.id)).toEqual([
    work.id,
    homes.sam,
  ]);
  await expect(
    personal.workspace.reorder({ ids: [work.id, work.id] }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(
    personal.workspace.remove({ id: homes.sam, name: "Wrong" }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await personal.workspace.remove({ id: homes.sam, name: "Personal" });
  await expect(
    personal.workspace.remove({ id: work.id, name: "Work" }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await personal.workspace.list()).toMatchObject([{ id: work.id }]);
});
test("one journal date per workspace, and no cross-account access by forged header", async () => {
  const work = await createWork();
  const first = await openDay(personal);
  const second = await openDay(caller(work.id));
  expect(first.documentId).not.toBe(second.documentId);
  expect((await openDay(personal)).documentId).toBe(first.documentId);
  await expect(openDay(caller(work.id, "pat"))).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
});
test("move a folder tree, preserving document IDs, child order and links while discovery stays local", async () => {
  const work = await createWork();
  const other = caller(work.id);
  const folder = await personal.tree.createFolder({
    destination,
    name: "Project",
  });
  const nested = { parent_node_id: folder.node_id };
  const first = await personal.tree.createPage({
    destination: nested,
    title: "Brief",
  });
  const second = await personal.tree.createPage({
    destination: nested,
    title: "Other",
  });
  const target = {
    documentId: first.page.document_id,
    kind: "document" as const,
  };
  const local = { query: "Brief" };
  await expect(
    other.tree.createPage({ destination: nested, title: "Invalid" }),
  ).rejects.toThrow();
  expect((await other.references.searchTargets(local)).items).toHaveLength(0);
  const { paths } = await personal.workspace.move({
    nodeId: folder.node_id,
    workspaceId: work.id,
  });
  expect(paths[0]).toBe(`/folders/${folder.folder.id}`);
  expect(paths.slice(1).sort()).toEqual(
    [`/pages/${first.page.id}`, `/pages/${second.page.id}`].sort(),
  );
  expect(
    (
      await orderedChildren({
        db,
        limit: 5,
        parentNodeId: folder.node_id,
        workspaceId: work.id,
      })
    ).edges.map((e) => e.node_id),
  ).toEqual([second.node_id, first.node_id]);
  expect(await personal.pages.getById({ id: first.page.id })).toBeNull();
  expect((await other.pages.getById({ id: first.page.id }))?.document_id).toBe(
    target.documentId,
  );
  expect((await personal.references.searchTargets(local)).items).toHaveLength(
    0,
  );
  expect(
    (
      await personal.references.searchTargets({
        ...local,
        readFrom: [work.id],
      })
    ).items,
  ).toHaveLength(1);
  expect(
    (await personal.references.getPreviews({ targets: [target] })).items[0]
      ?.preview,
  ).toMatchObject({
    href: `https://journl.example/w/${work.id}/pages/${first.page.id}`,
  });
  expect(
    (
      await caller(homes.pat, "pat").references.getPreviews({
        targets: [target],
      })
    ).items[0]?.preview.status,
  ).toBe("unavailable");
  await other.workspace.remove({ id: work.id, name: "Work" });
  expect(
    (await personal.references.getPreviews({ targets: [target] })).items[0]
      ?.preview.status,
  ).toBe("unavailable");
});

test("move to an exact place in another workspace, and back again", async () => {
  const work = await createWork();
  const other = caller(work.id);
  const page = (from: typeof personal, title: string, parent?: string) =>
    from.tree.createPage({
      destination: { parent_node_id: parent ?? null, position: "after" },
      title,
    });
  const names = async (from: typeof personal, parent: string | null = null) =>
    (
      await from.tree.getChildrenPaginated({ limit: 9, parent_node_id: parent })
    ).items.map((item) =>
      item.kind === "page" ? item.page.title : item.folder.name,
    );
  const first = await page(personal, "First");
  const folder = await personal.tree.createFolder({
    destination: { parent_node_id: null, position: "after" },
    name: "Project",
  });
  const brief = await page(personal, "Brief", folder.node_id);
  await page(personal, "Last");
  const plans = await other.tree.createFolder({ destination, name: "Plans" });
  const spring = await page(other, "Spring", plans.node_id);
  await page(other, "Summer", plans.node_id);

  await personal.workspace.move({
    destination: {
      anchor_edge_id: spring.edge_id,
      parent_node_id: plans.node_id,
      position: "after",
    },
    nodeId: folder.node_id,
    workspaceId: work.id,
  });
  expect(await names(personal)).toEqual(["First", "Last"]);
  expect(await names(other, plans.node_id)).toEqual([
    "Spring",
    "Project",
    "Summer",
  ]);
  expect(await names(other, folder.node_id)).toEqual(["Brief"]);

  await other.workspace.move({
    destination: {
      anchor_edge_id: first.edge_id,
      parent_node_id: null,
      position: "after",
    },
    nodeId: folder.node_id,
    workspaceId: homes.sam,
  });
  expect(await names(personal)).toEqual(["First", "Project", "Last"]);
  expect(await names(other, plans.node_id)).toEqual(["Spring", "Summer"]);

  // Not into itself, and not into a folder of a third place.
  for (const parent_node_id of [folder.node_id, crypto.randomUUID()])
    await expect(
      personal.workspace.move({
        destination: { parent_node_id },
        nodeId: folder.node_id,
        workspaceId: work.id,
      }),
    ).rejects.toThrow();
  await expect(
    personal.workspace.move({
      destination: { anchor_edge_id: brief.edge_id, parent_node_id: null },
      nodeId: folder.node_id,
      workspaceId: work.id,
    }),
  ).rejects.toThrow();
  expect(await names(personal)).toEqual(["First", "Project", "Last"]);
  expect(await names(personal, folder.node_id)).toEqual(["Brief"]);
});

test("an account without a workspace gets one, also when two tabs open at once", async () => {
  await db.delete(schema.Workspace);
  const [first, second] = await Promise.all([
    openWorkspaces(db, "sam"),
    openWorkspaces(db, "sam"),
  ]);
  expect(first).toMatchObject([{ icon: "House", name: "Personal" }]);
  expect(second).toEqual(first);
  expect(await openWorkspaces(db, "sam")).toEqual(first);
  await expect(openWorkspaces(db, "nobody")).rejects.toMatchObject({
    code: "UNAUTHORIZED",
  });
});

test("concurrent deletes leave one accessible workspace", async () => {
  const work = await createWork();
  const results = await Promise.allSettled([
    personal.workspace.remove({ id: homes.sam, name: "Personal" }),
    personal.workspace.remove({ id: work.id, name: "Work" }),
  ]);
  expect(
    results.filter((result) => result.status === "fulfilled"),
  ).toHaveLength(1);
  expect(await personal.workspace.list()).toHaveLength(1);
});

test("a failed move rolls back both lists and the document's home", async () => {
  const work = await createWork();
  const first = await personal.tree.createPage({ destination, title: "Keep" });
  const second = await personal.tree.createPage({
    destination,
    title: "Also keep",
  });
  const before = await orderedChildren({
    db,
    limit: 5,
    parentNodeId: null,
    workspaceId: homes.sam,
  });
  await expect(
    db.transaction(async (tx) => {
      await moveSubtree(tx, homes.sam, work.id, first.node_id);
      throw new Error("interrupted");
    }),
  ).rejects.toThrow("interrupted");
  expect(
    (
      await orderedChildren({
        db,
        limit: 5,
        parentNodeId: null,
        workspaceId: homes.sam,
      })
    ).edges,
  ).toEqual(before.edges);
  expect(
    (
      await orderedChildren({
        db,
        limit: 5,
        parentNodeId: null,
        workspaceId: work.id,
      })
    ).edges,
  ).toEqual([]);
  expect(await personal.pages.getById({ id: first.page.id })).toMatchObject({
    document_id: first.page.document_id,
  });
  await expect(
    caller(homes.sam, "pat").workspace.move({
      nodeId: second.node_id,
      workspaceId: work.id,
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

const day = { date: "2026-12-19" };
async function openDay(from: typeof personal) {
  const { document } = await from.journal.getByDate(day);
  if (!document) throw new Error("Missing document");
  return document;
}
/** Write a paragraph the way a browser tab that shows `opened` would. */
async function write(
  from: typeof personal,
  opened: DocumentSnapshot,
  content: Extract<DocumentBlock, { type: "paragraph" }>["content"],
) {
  const tab = openReplica({
    definition: journlDocument,
    update: Buffer.from(opened.state, "base64"),
  });
  const stateVector = Buffer.from(tab.stateVector()).toString("base64");
  const update = tab.edit([
    {
      afterId: null,
      block: { content, id: crypto.randomUUID(), type: "paragraph" },
      parentId: null,
      type: "insert",
    },
  ]);
  tab.destroy();
  if (!update) throw new Error("Missing local edit");
  const { saved } = await from.document.commit({
    account: "sam",
    base: opened.revision,
    documentId: opened.documentId,
    id: crypto.randomUUID(),
    protocol: documentProtocol,
    stateVector,
    update: Buffer.from(update).toString("base64"),
  });
  expect(saved).toBe(true);
}

test("a move does not count as an edit", async () => {
  const work = await createWork();
  const { page, node_id } = await personal.tree.createPage({
    destination,
    title: "Old note",
  });
  const opened = (await personal.pages.getById({ id: page.id }))?.document;
  if (!opened) throw new Error("Missing document");
  await write(personal, opened, "Written long ago");
  const edited = "2020-01-02 03:04:05+00";
  const tables = [
    "document",
    "page",
    "tree_node",
    "block_node",
    "block_search_text",
  ];
  for (const table of tables)
    await client`UPDATE ${client(table)} SET updated_at = ${edited}`;

  await personal.workspace.move({ nodeId: node_id, workspaceId: work.id });

  for (const table of tables) {
    const rows = await client`
      SELECT workspace_id, updated_at = ${edited} AS unchanged FROM ${client(table)}`;
    expect(rows, table).not.toHaveLength(0);
    for (const row of rows)
      expect(row, table).toEqual({ unchanged: true, workspace_id: work.id });
  }
});

test("move a journal entry to the same empty day in another workspace", async () => {
  const work = await createWork();
  const other = caller(work.id);
  const opened = await openDay(personal);
  await write(personal, opened, "Quarterly review");
  // Looking at the empty day there must not get in the way.
  const blank = await openDay(other);
  await personal.journal.move({
    date: day.date,
    documentId: opened.documentId,
    workspaceId: work.id,
  });
  expect(await personal.journal.getByDate(day)).not.toHaveProperty(
    "document_id",
  );
  expect(await other.journal.getByDate(day)).toMatchObject({
    document_id: opened.documentId,
  });
  expect(await personal.journal.getWorkspacesByDate(day)).toEqual([work.id]);
  expect((await openDay(other)).documentId).toBe(opened.documentId);
  expect((await openDay(personal)).documentId).not.toBe(opened.documentId);
  expect(
    await db.query.Document.findFirst({ where: { id: blank.documentId } }),
  ).toBeUndefined();
  const nodes = await db.query.BlockNode.findMany({
    where: { document_id: opened.documentId },
  });
  expect(new Set(nodes.map((node) => node.workspace_id))).toEqual(
    new Set([work.id]),
  );
  // A tab that still shows the entry in its old place can finish saving.
  await write(personal, opened, "Late edit");
  expect(
    JSON.stringify(
      await other.journal.getBetween({ from: day.date, to: day.date }),
    ),
  ).toContain("Late edit");
});

test("moving a journal entry never replaces or merges writing", async () => {
  const work = await createWork();
  const other = caller(work.id);
  const mine = await openDay(personal);
  const theirs = await openDay(other);
  await write(personal, mine, "Personal");
  await write(other, theirs, "Work");
  const move = {
    date: day.date,
    documentId: mine.documentId,
    workspaceId: work.id,
  };
  await expect(personal.journal.move(move)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "That workspace already has an entry for this day.",
  });
  await expect(
    personal.journal.move({ ...move, workspaceId: homes.pat }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(
    caller(homes.pat, "pat").document.read({
      account: "pat",
      documentId: mine.documentId,
      protocol: documentProtocol,
      stateVector: "AA==",
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(await personal.journal.getByDate(day)).toMatchObject({
    document_id: mine.documentId,
  });
  expect(await other.journal.getByDate(day)).toMatchObject({
    document_id: theirs.documentId,
  });
});

test("a link search covers one workspace or all of them, and never another account", async () => {
  const work = await createWork();
  const other = caller(work.id);
  const folder = await personal.tree.createFolder({
    destination,
    name: "Home",
  });
  await personal.tree.createPage({
    destination: { parent_node_id: folder.node_id },
    title: "Balcony garden",
  });
  await other.tree.createPage({ destination, title: "Balcony launch" });
  await caller(homes.pat, "pat").tree.createPage({
    destination,
    title: "Balcony secrets",
  });
  const search = { query: "balcony" };
  expect((await personal.references.searchTargets(search)).items).toMatchObject(
    [{ folder: "Home", title: "Balcony garden", workspaceId: homes.sam }],
  );
  const { items } = await personal.references.searchTargets({
    ...search,
    readFrom: "all",
  });
  expect(items).toHaveLength(2);
  expect(items).toContainEqual(
    expect.objectContaining({
      folder: null,
      href: expect.stringContaining(`/w/${work.id}/pages/`),
      title: "Balcony launch",
      workspaceId: work.id,
    }),
  );
  await expect(
    caller(homes.pat, "pat").references.searchTargets({
      ...search,
      readFrom: [work.id],
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });

  const [linked] = items.filter((item) => item.workspaceId === work.id);
  const targets = [
    { documentId: linked?.documentId ?? "", kind: "document" as const },
  ];
  const [away, home] = await Promise.all(
    [personal, other].map((from) => from.references.getPreviews({ targets })),
  );
  expect(away?.items[0]?.preview).toMatchObject({
    title: "Balcony launch",
    workspace: { icon: "BriefcaseBusiness", name: "Work" },
  });
  expect(home?.items[0]?.preview).toMatchObject({
    title: "Balcony launch",
    workspace: undefined,
  });
});

test("a link search finds a journal entry however its date is written", async () => {
  await personal.workspace.list();
  for (const date of ["2026-12-18", "2026-11-02"]) {
    const [document] = await db
      .insert(schema.Document)
      .values({ user_id: "sam", workspace_id: homes.sam })
      .returning();
    await db.insert(schema.JournalEntry).values({
      date,
      document_id: document?.id ?? "",
      user_id: "sam",
      workspace_id: homes.sam,
    });
  }
  const find = async (query: string, today = "2026-12-19") =>
    (await personal.references.searchTargets({ query, today })).items.map(
      (item) => item.title,
    );
  for (const query of [
    "2026-12-18",
    "December 18",
    "dec 18, 2026",
    "18 dec",
    "friday",
    "yes",
  ])
    expect(await find(query), query).toEqual(["2026-12-18"]);
  expect(await find("yesterday", "2026-12-25")).toEqual([]);
  expect(await find("")).toHaveLength(2);
});

test("links around a note stay inside the workspaces that may be read", async () => {
  const work = await createWork();
  const other = caller(work.id);
  const plan = await personal.tree.createPage({ destination, title: "Plan" });
  const budget = await other.tree.createPage({ destination, title: "Budget" });
  for (const [api, from, to] of [
    [personal, plan, `/w/${work.id}/pages/${budget.page.id}`],
    [other, budget, `/w/${homes.sam}/pages/${plan.page.id}`],
  ] as const) {
    const opened = await api.pages.getById({ id: from.page.id });
    if (!opened?.document) throw new Error("Missing document");
    await write(api, opened.document, [
      {
        content: [{ styles: {}, text: "See also", type: "text" }],
        href: to,
        type: "link",
      },
    ]);
  }
  const around = { documentId: plan.page.document_id };
  const both = await personal.references.queryNeighbors({
    ...around,
    readFrom: "all",
  });
  expect(both.neighbors).toMatchObject([
    {
      directions: ["outgoing", "incoming"],
      occurrences: [
        { sourceHref: expect.stringContaining(`/w/${homes.sam}/pages/`) },
        { sourceHref: expect.stringContaining(`/w/${work.id}/pages/`) },
      ],
      preview: { status: "ready", title: "Budget" },
    },
  ]);
  const here = await personal.references.queryNeighbors(around);
  expect(here.neighbors).toMatchObject([
    { directions: ["outgoing"], preview: { status: "unavailable" } },
  ]);
  await expect(
    personal.references.queryNeighbors({ ...around, readFrom: [work.id] }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});
