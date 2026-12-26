import { randomUUID } from "node:crypto";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import { eq, sql } from "@acme/db";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { journlDocument } from "@acme/document/definition";
import { beforeAll, expect, test, vi } from "vitest";
import { documents } from "~/documents/server";
import { titleProtocol } from "~/documents/title-protocol";
import { refreshExploreSnapshot } from "~/explore/snapshots";
import { type BlockTransaction, saveBlocks } from "~/model/blocks";
import { afterResponse } from "~/testing/after-response";
import { type Refused, send } from "~/testing/document-requests";
import { createPostgresFixture } from "~/testing/postgres";
import { createTRPCRouter, type TRPCContext } from "~/trpc/trpc";
import { documentRouter } from "./document";
import { exploreRouter } from "./explore";
import { foldersRouter } from "./folders";
import type { ApiRouter } from "./index";
import { journalRouter } from "./journal";
import { notesRouter } from "./notes";
import { pagesRouter } from "./pages";
import { referencesRouter } from "./references";
import { treeRouter } from "./tree";
import { workspaceRouter } from "./workspace";

const mocks = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@acme/db/client", () => ({
  get db() {
    return mocks.db;
  },
}));
vi.mock("~/env", () => ({
  env: {
    AUTH_TRUSTED_ORIGINS: "https://journl.example",
    PUBLIC_WEB_URL: "https://journl.example",
  },
}));
vi.mock("~/usage/guards", () => ({ checkUsageQuota: vi.fn() }));
vi.mock("~/usage/quota", () => ({ getUsageQuota: () => ({ canUse: true }) }));
vi.mock("~/explore/dispatch", () => ({ dispatchExploreRefresh: vi.fn() }));
vi.mock("~/workflows/folder-deletion-outbox", () => ({
  dispatchFolderDeletionCleanup: vi.fn(),
  recoverFolderDeletionOutbox: vi.fn(),
}));
vi.mock("~/workflows/document-embedding", () => ({
  startDocumentEmbedding: vi.fn(),
}));
vi.mock("~/references/external-preview", () => ({
  externalPreviews: { resolve: async () => ({ status: "unavailable" }) },
}));
const vector = Array.from({ length: 1536 }, () => 0.5);
vi.mock("ai", async (original) => ({
  ...(await original<typeof import("ai")>()),
  embed: async () => ({ embedding: vector }),
}));

const { db: database } = createPostgresFixture(schema);
let db = database;
mocks.db = db;

/** Undo everything that a test does, so that all of them can share one start. */
async function undone(work: () => Promise<void>) {
  const finished = new Error("Finished");
  const attempt = database.transaction(async (tx) => {
    mocks.db = db = tx as unknown as typeof database;
    await work();
    await afterResponse();
    throw finished;
  });
  try {
    await expect(attempt).rejects.toBe(finished);
  } finally {
    mocks.db = db = database;
  }
}

/** They read the account and nothing in a workspace. */
type AccountRouters = "chat" | "invite" | "subscription" | "usage";
const routers = {
  document: documentRouter,
  explore: exploreRouter,
  folders: foldersRouter,
  journal: journalRouter,
  notes: notesRouter,
  pages: pagesRouter,
  references: referencesRouter,
  tree: treeRouter,
  workspace: workspaceRouter,
} satisfies Record<
  // A new router fails here until it has cases below.
  Exclude<keyof ApiRouter["_def"]["record"], AccountRouters>,
  unknown
>;
const router = createTRPCRouter(routers);
const homes = { pat: randomUUID(), sam: randomUUID() };
let work: string;
/** In everything that Sam writes and names. */
const SECRET = "zebrafinch";
const date = "2026-10-01";

const caller = (account: string, workspaceId: string) =>
  router.createCaller({
    db,
    headers: new Headers(),
    session: { user: { id: account } },
    workspaceId,
  } as TRPCContext);

const text = (id: string, value: string, extra: unknown[] = []) =>
  ({
    args: {
      data: {
        content: [{ styles: {}, text: value, type: "text" }, ...extra],
        props: {},
        type: "paragraph",
      },
      id,
      parent_id: null,
    },
    type: "block_upsert",
  }) as BlockTransaction;

const badge = (documentId: string, label: string) => ({
  props: {
    blockId: "",
    documentId,
    label,
    targetKind: "document",
    url: "",
    version: 1,
  },
  type: "contentReference",
});

async function write(documentId: string, changes: BlockTransaction[]) {
  const document = await db.query.Document.findFirst({
    where: { id: documentId },
  });
  if (!document) throw new Error("Missing document");
  await db.transaction((tx) => saveBlocks(tx, document, changes));
}

/** Everything that Sam owns, and the inputs that address it. */
async function seed() {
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
      name: owner_id === "sam" ? `${SECRET} home` : "Personal",
      owner_id,
    });
  const sam = caller("sam", homes.sam);
  work = (await sam.workspace.create({ icon: "House", name: `${SECRET} work` }))
    .id;
  const top = { parent_node_id: null };
  const folder = await sam.tree.createFolder({
    destination: top,
    name: `${SECRET} folder`,
  });
  const inFolder = { parent_node_id: folder.node_id };
  const page = await sam.tree.createPage({
    destination: inFolder,
    title: `${SECRET} page`,
  });
  const other = await sam.tree.createPage({
    destination: top,
    title: `${SECRET} other`,
  });
  const block = randomUUID();
  const otherBlock = randomUUID();
  await write(page.page.document_id, [text(block, `${SECRET} writing`)]);
  await write(other.page.document_id, [
    text(otherBlock, `${SECRET} mention`, [
      badge(page.page.document_id, `${SECRET} label`),
      {
        content: [{ styles: {}, text: "site", type: "text" }],
        href: "https://example.org/a",
        type: "link",
      },
    ]),
  ]);
  const day = await sam.journal.getByDate({ date });
  if (!day.document) throw new Error("Missing day");
  const entry = day.document.documentId;
  await write(entry, [
    text(randomUUID(), `${SECRET} day`, [
      badge(page.page.document_id, `${SECRET} label`),
    ]),
  ]);
  const model = (await import("~/ai/models")).models.embedding.modelId;
  await db.insert(schema.DocumentEmbedding).values(
    [page.page.document_id, entry].map((document_id) => ({
      chunk_id: 0,
      chunk_markdown_text: `${SECRET} chunk`,
      chunk_raw_text: `${SECRET} chunk`,
      document_id,
      metadata: {
        documentTitle: `${SECRET} title`,
        excerptKeywords: SECRET,
        sectionSummary: SECRET,
      },
      model,
      user_id: "sam",
      vector,
      workspace_id: homes.sam,
    })),
  );
  await refreshExploreSnapshot(homes.sam);
  const [cluster] = await db
    .select({ id: schema.ExploreClusterSnapshot.cluster_id })
    .from(schema.ExploreClusterSnapshot);
  const [state] = await db
    .select({ snapshot: schema.ExploreState.active_snapshot_id })
    .from(schema.ExploreState);
  const opened = await documents.for("sam").load(page.page.document_id);
  if ("damaged" in opened) throw new Error("The page is damaged");
  const tab = openReplica({
    definition: journlDocument,
    update: Buffer.from(opened.state, "base64"),
  });
  const stateVector = Buffer.from(tab.stateVector()).toString("base64");
  const update = tab.edit([
    {
      data: { content: "Changed", type: "paragraph" },
      id: block,
      type: "update",
    },
  ]);
  tab.destroy();
  if (!update || !cluster || !state?.snapshot) throw new Error("Missing seed");
  const edge = await db.query.TreeEdge.findFirst({
    where: { node_id: other.node_id },
  });
  return {
    block,
    cluster: cluster.id,
    documentId: page.page.document_id,
    edge: edge?.id ?? "",
    entry,
    folder: folder.folder.id,
    folderNode: folder.node_id,
    node: page.node_id,
    page: page.page.id,
    snapshot: state.snapshot,
    title: page.page.title,
    write: {
      base: opened.revision,
      id: randomUUID(),
      stateVector,
      update: Buffer.from(update).toString("base64"),
    },
  };
}
type Seed = Awaited<ReturnType<typeof seed>>;

const readFrom = () => [homes.sam];
/** For every procedure, the input that reads or changes what Sam has. */
const calls: Record<string, (s: Seed, account: string) => unknown> = {
  "document.delete": (s) => ({ id: s.documentId }),
  "explore.getCluster": (s) => ({ clusterId: s.cluster }),
  "explore.getClusterMap": (s) => ({ clusterId: s.cluster }),
  "explore.listClusterMembers": (s) => ({ clusterId: s.cluster }),
  "explore.listClusterSources": (s) => ({ clusterId: s.cluster }),
  "explore.listClusters": () => ({}),
  "explore.listRecentNotes": () => ({}),
  "explore.listSourceContexts": (s) => ({
    clusterId: s.cluster,
    key: `document:${s.documentId}`,
  }),
  "explore.listThreadConnections": (s) => ({
    clusterId: s.cluster,
    snapshotId: s.snapshot,
  }),
  "explore.memberships": (s) => ({ documentId: s.documentId }),
  "explore.renameCluster": (s) => ({ clusterId: s.cluster, name: "Taken" }),
  "folders.getById": (s) => ({ id: s.folder }),
  "folders.getByUser": () => undefined,
  "folders.rename": (s) => ({ id: s.folder, name: "Taken" }),
  "journal.convertToPage": (s) => ({
    date,
    documentId: s.entry,
    title: "Taken",
  }),
  "journal.getBetween": () => ({
    from: "2026-09-01",
    readFrom: readFrom(),
    to: "2026-11-01",
  }),
  "journal.getByDate": () => ({ date }),
  "journal.getDates": () => ({ from: "2026-09-01" }),
  "journal.getFeed": () => ({ around: date }),
  "journal.getRelevantEntries": () => ({
    query: SECRET,
    readFrom: readFrom(),
    threshold: 0,
  }),
  "journal.getWorkspacesByDate": () => ({ date }),
  "journal.move": (s) => ({ date, documentId: s.entry, workspaceId: work }),
  "notes.getSimilarNotes": () => ({
    query: SECRET,
    readFrom: readFrom(),
    threshold: 0,
  }),
  "pages.duplicate": (s) => ({ id: s.page }),
  "pages.getAll": () => ({ query: "" }),
  "pages.getById": (s) => ({ id: s.page }),
  "pages.getRelevantPages": () => ({
    query: SECRET,
    readFrom: readFrom(),
    threshold: 0,
  }),
  "pages.updateTitle": (s, account) => ({
    account,
    documentId: s.documentId,
    id: randomUUID(),
    protocol: titleProtocol,
    replaces: s.title,
    title: "Taken",
  }),
  "references.getEmbedContent": (s) => ({
    targets: [{ documentId: s.documentId }],
  }),
  "references.getGraph": (s) => ({ seedDocumentId: s.documentId }),
  "references.getPreviews": (s) => ({
    targets: [{ documentId: s.documentId, kind: "document" }],
  }),
  "references.listBacklinks": (s) => ({ documentId: s.documentId }),
  "references.listOccurrences": (s) => ({
    direction: "incoming",
    documentId: s.documentId,
  }),
  "references.queryNeighbors": (s) => ({
    documentId: s.documentId,
    readFrom: readFrom(),
  }),
  "references.resolveUrls": (s) => ({
    urls: [
      `https://journl.example/w/${homes.sam}/pages/${s.page}#block=${s.block}`,
      `https://journl.example/w/${homes.pat}/pages/${s.page}`,
      `https://journl.example/w/${homes.sam}/journal/${date}`,
    ],
  }),
  "references.searchTargets": () => ({ query: SECRET, readFrom: readFrom() }),
  "tree.createFolder": (s) => ({
    destination: { parent_node_id: s.folderNode },
    name: "Taken",
  }),
  "tree.createPage": (s) => ({
    destination: { anchor_edge_id: s.edge, parent_node_id: null },
    title: "Taken",
  }),
  "tree.deleteFolder": (s) => ({ folder_id: s.folder }),
  "tree.getAncestorPath": (s) => ({ node_id: s.node }),
  "tree.getChildrenPaginated": (s) => ({ parent_node_id: s.folderNode }),
  "tree.getNestedPagesPaginated": (s) => ({ folder_id: s.folder }),
  "tree.moveItem": (s) => ({
    destination: { parent_node_id: null },
    node_id: s.node,
  }),
  "workspace.counts": () => ({ id: homes.sam }),
  "workspace.move": (s) => ({ nodeId: s.node, workspaceId: work }),
  "workspace.remove": () => ({ id: homes.sam, name: `${SECRET} home` }),
  "workspace.reorder": () => ({ ids: [work, homes.sam] }),
  "workspace.update": () => ({ icon: "House", id: homes.sam, name: "Taken" }),
  "workspace.visit": () => undefined,
};
/** What Sam reads, where that holds no name or text. */
const answers: Record<string, RegExp> = {
  "explore.listClusterSources": /example\.org/,
  "explore.listThreadConnections": /"snapshotId":"\w/,
  "journal.getDates": /2026-10-01/,
  "journal.getWorkspacesByDate": /\w{8}-\w{4}/,
  "workspace.counts": /"pages":2/,
};
/** They take nothing that could name someone else's notes. */
const harmless = ["workspace.create", "workspace.list"];

const run = (
  account: string,
  workspaceId: string,
  path: string,
  input: unknown,
) => {
  const [group, name] = path.split(".") as [string, string];
  const target = caller(account, workspaceId) as unknown as Record<
    string,
    Record<string, (input: unknown) => Promise<unknown>>
  >;
  const procedure = target[group]?.[name];
  if (!procedure) throw new Error(`No procedure ${path}`);
  return procedure(input);
};

/** Every row in the database, apart from what belongs to Pat. */
async function rows() {
  const tables = await db.execute<{ name: string }>(sql`
    select table_name as name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'`);
  const found = await db.execute<{ row: string; name: string }>(
    sql.join(
      tables.map(
        ({ name }) =>
          sql`select ${name} as name, t::text as row from ${sql.identifier(name)} t`,
      ),
      sql` union all `,
    ),
  );
  return found
    .filter(({ row }) => !row.includes("pat") && !row.includes(homes.pat))
    .map(({ name, row }) => `${name} ${row}`)
    .sort();
}

let seeded: Seed;
beforeAll(async () => {
  seeded = await seed();
}, 30_000);

test("the sweep covers every procedure", () => {
  expect(Object.keys(router._def.procedures).sort()).toEqual(
    [...Object.keys(calls), ...harmless].sort(),
  );
});

test.each(Object.keys(calls))("another account gets nothing from %s", (path) =>
  undone(async () => {
    const input = (account: string) => calls[path]?.(seeded, account);
    const before = await rows();
    for (const header of [homes.sam, homes.pat]) {
      const outcome = await run("pat", header, path, input("pat")).then(
        (answer) => ({ answer, code: "answered" }),
        (error) => ({ answer: String(error), code: error.code }),
      );
      // Sam's workspace opens for nobody else. Their own can answer: it's empty.
      if (header === homes.sam)
        expect(["CONFLICT", "NOT_FOUND"]).toContain(outcome.code);
      else expect(outcome.code).not.toBe("INTERNAL_SERVER_ERROR");
      const shown = JSON.stringify(outcome.answer) ?? "";
      for (const mark of [SECRET, work]) expect(shown).not.toContain(mark);
    }
    // Pat can get empty days. Nothing of Sam's may change or gain a row.
    const after = await rows();
    expect(before.filter((row) => !after.includes(row))).toEqual([]);
    for (const row of after.filter((row) => !before.includes(row)))
      for (const mark of [SECRET, "sam", homes.sam, work])
        expect(row).not.toContain(mark);
    // Sam's own call does something, or the checks above prove nothing.
    const answer = await run("sam", homes.sam, path, input("sam"));
    const changed = (await rows()).join() !== after.join();
    if (!changed)
      expect(JSON.stringify(answer)).toMatch(answers[path] ?? SECRET);
  }),
);

test.each(["commit", "read"] as const)(
  "another account can't %s a note",
  (action) =>
    undone(async () => {
      const { documentId, write } = seeded;
      const body = {
        documentId,
        stateVector: "AA==",
        ...(action === "commit" && write),
      };
      const before = await rows();
      await expect(send("pat", action, body)).rejects.toMatchObject({
        reason: "missing",
      } satisfies Partial<Refused>);
      expect(await rows()).toEqual(before);
      // Sam's own request works, or this proves nothing.
      const answer = await send("sam", action, body);
      expect(answer).not.toMatchObject({ saved: false });
    }),
);

test("Pat's own things can't go into, or point at, what is Sam's", () =>
  undone(async () => {
    const pat = caller("pat", homes.pat);
    const second = await pat.workspace.create({
      icon: "House",
      name: "pat second",
    });
    const mine = await pat.tree.createPage({
      destination: { parent_node_id: null },
      title: "pat page",
    });
    const day = await pat.journal.getByDate({ date });
    if (!day.document) throw new Error("Missing day");
    await write(day.document.documentId, [text(randomUUID(), "pat day")]);
    const before = await rows();
    const refused = async (attempt: Promise<unknown>) =>
      String(
        await attempt.then(
          () => "answered",
          (error: { code?: string }) => error.code ?? error,
        ),
      );
    const results = {
      dayToSam: await refused(
        pat.journal.move({
          date,
          documentId: day.document.documentId,
          workspaceId: homes.sam,
        }),
      ),
      pageBesideSams: await refused(
        pat.tree.moveItem({
          destination: { anchor_edge_id: seeded.edge, parent_node_id: null },
          node_id: mine.node_id,
        }),
      ),
      pageIntoSamsFolder: await refused(
        pat.tree.moveItem({
          destination: { parent_node_id: seeded.folderNode },
          node_id: mine.node_id,
        }),
      ),
      pageToSam: await refused(
        pat.workspace.move({ nodeId: mine.node_id, workspaceId: homes.sam }),
      ),
      pageToSecondBesideSams: await refused(
        pat.workspace.move({
          destination: { anchor_edge_id: seeded.edge, parent_node_id: null },
          nodeId: mine.node_id,
          workspaceId: second.id,
        }),
      ),
      pageToSecondInSamsFolder: await refused(
        pat.workspace.move({
          destination: { parent_node_id: seeded.folderNode },
          nodeId: mine.node_id,
          workspaceId: second.id,
        }),
      ),
      samsNoteMentioned: await refused(
        write(mine.page.document_id, [
          text(randomUUID(), "pat mention", [badge(seeded.documentId, "x")]),
        ]),
      ),
      samsPageLinked: await refused(
        write(mine.page.document_id, [
          text(randomUUID(), "pat link", [
            {
              content: [{ styles: {}, text: "l", type: "text" }],
              href: `https://journl.example/w/${homes.sam}/pages/${seeded.page}`,
              type: "link",
            },
          ]),
        ]),
      ),
    };
    expect(results).toEqual({
      dayToSam: "NOT_FOUND",
      pageBesideSams: "NOT_FOUND",
      pageIntoSamsFolder: "NOT_FOUND",
      pageToSam: "NOT_FOUND",
      pageToSecondBesideSams: "NOT_FOUND",
      pageToSecondInSamsFolder: "NOT_FOUND",
      samsNoteMentioned: "BAD_REQUEST",
      // Saved as text. It must not become a reference to Sam's page.
      samsPageLinked: "answered",
    });
    const targets = await db
      .select({ id: schema.DocumentReference.target_document_id })
      .from(schema.DocumentReference)
      .where(eq(schema.DocumentReference.user_id, "pat"));
    expect(targets).toEqual([]);
    expect(await rows()).toEqual(before);
  }));
