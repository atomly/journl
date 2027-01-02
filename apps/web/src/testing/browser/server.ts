import { spawn } from "node:child_process";
import { once } from "node:events";
import { access, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import { relations } from "@acme/db/relations";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { documentRows } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { parityBlocks, tableRow } from "@acme/document/fixtures";
import { ALGORITHM_VERSION } from "@acme/graph/config";
import { Memory } from "@mastra/memory";
import { PostgresStore } from "@mastra/pg";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { hashPassword } from "better-auth/crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { MASTRA_SCHEMA } from "../../ai/mastra/memory/schema";
import { insertEdge } from "../../model/tree/order";
import { createTestTables } from "../postgres-schema";
import { storeValues } from "../store-values";
import { startAIGatewayStub } from "./ai-gateway";
import { blockTypeExamples } from "./block-type-examples";
import { browserFixture as data, fixtureId } from "./data";
import unsentEdits from "./unsent-edits.json" with { type: "json" };

/**
 * How the app runs during browser tests, chosen with `BROWSER_TEST_SERVER`.
 *
 * - `dev`: `next dev`. Pages compile on first visit and edits apply at once.
 *   The default, for local work.
 * - `build`: `next start` on the production build already in `.next`. Closer
 *   to what ships, with nothing compiled during a test. CI uses it.
 */
const SERVER_MODES = ["dev", "build"] as const;

/**
 * How long the server keeps an idle connection open. Tests send requests of
 * their own over connections that Playwright reuses. With the default of a few
 * seconds, the server can hang up just as the next request arrives, and the
 * test fails with `ECONNRESET`. This is longer than any test may take.
 */
const KEEP_ALIVE_MS = 180_000;

const { values: server } = parseArgs({
  options: {
    hostname: { default: "127.0.0.1", type: "string" },
    port: { default: "3100", type: "string" },
  },
});

// biome-ignore lint/style/noProcessEnv: The browser test runner chooses its server before the app configuration exists.
const serverMode = process.env.BROWSER_TEST_SERVER ?? "dev";
if (!SERVER_MODES.includes(serverMode as (typeof SERVER_MODES)[number]))
  throw new Error(
    `BROWSER_TEST_SERVER must be one of ${SERVER_MODES.join(", ")}, not "${serverMode}".`,
  );
// Never build here: a build started by the tests could hide a stale or failed one.
if (serverMode === "build")
  await access(join(process.cwd(), ".next", "BUILD_ID")).catch(() => {
    throw new Error(
      "BROWSER_TEST_SERVER=build needs a production build. Run `pnpm --filter @acme/web build` first.",
    );
  });

// No environment file or supplied database URL is consulted. This server owns its database.
const container = await new PostgreSqlContainer("pgvector/pgvector:pg17")
  .withDatabase("journl_browser")
  .withStartupTimeout(120000)
  .start();
const client = postgres(container.getConnectionUri(), { max: 1 });
const aiGateway = await startAIGatewayStub();
let child: ReturnType<typeof spawn> | undefined;
let stopping = false;
let workflowDataDir: string | undefined;
async function cleanup() {
  if (stopping) return;
  stopping = true;
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill("SIGTERM");
    await once(child, "exit");
  }
  aiGateway.close();
  try {
    await client.end({ timeout: 5 });
  } finally {
    try {
      await container.stop();
    } finally {
      if (workflowDataDir)
        await rm(workflowDataDir, { force: true, recursive: true });
    }
  }
}
process.once("SIGTERM", () => {
  void cleanup().then(() => process.exit(0));
});
process.once("SIGINT", () => {
  void cleanup().then(() => process.exit(0));
});
try {
  workflowDataDir = await mkdtemp(join(tmpdir(), "journl-browser-workflows-"));
  await client.unsafe("CREATE EXTENSION IF NOT EXISTS vector");
  await createTestTables(client, schema);
  const db = drizzle({ client, relations });
  const password = await hashPassword(data.password);
  await db.insert(schema.user).values([
    {
      email: data.workspaceEmail,
      emailVerified: true,
      id: data.workspaceOwner,
      name: "Maya Lee",
    },
    {
      email: data.email,
      emailVerified: true,
      id: data.owner,
      name: "Browser owner",
    },
    {
      email: data.otherEmail,
      emailVerified: true,
      id: data.otherOwner,
      name: "Other owner",
    },
    {
      email: data.paginationEmail,
      emailVerified: true,
      id: data.paginationOwner,
      name: "Pagination owner",
    },
    {
      email: data.scrollEmail,
      emailVerified: true,
      id: data.scrollOwner,
      name: "Scroll owner",
    },
    {
      email: data.newEmail,
      emailVerified: true,
      id: data.newOwner,
      name: "New owner",
    },
  ]);
  for (const account of [
    "workspaceOwner",
    "owner",
    "otherOwner",
    "paginationOwner",
    "scrollOwner",
  ] as const)
    await createWorkspace(db, {
      icon: "House",
      id: data.workspaces[account],
      name: "Personal",
      owner_id: data[account],
    });
  await db.insert(schema.inviteCode).values({ code: data.inviteCode });
  await db.insert(schema.Plan).values([
    {
      displayName: "Browser Pro",
      id: "browser-pro",
      name: "browser-pro",
      quota: 1000000,
    },
    // Background usage tracking needs a plan for accounts without a subscription.
    { displayName: "Free", id: "free", name: "free", quota: 1000000 },
  ]);
  await db.insert(schema.Price).values(
    (
      [
        ["browser-pro", 1000],
        ["free", 0],
      ] as const
    ).map(([planId, unitAmount]) => ({
      currency: "usd",
      id: `${planId}-price`,
      planId,
      recurring: { interval: "month" as const, intervalCount: 1 },
      type: "recurring" as const,
      unitAmount,
    })),
  );
  await db.insert(schema.Subscription).values({
    id: "browser-subscription",
    periodEnd: new Date("2099-01-01"),
    periodStart: new Date("2026-01-01"),
    planName: "browser-pro",
    referenceId: data.owner,
    status: "active",
  });
  await db.insert(schema.account).values(
    [
      data.newOwner,
      data.owner,
      data.otherOwner,
      data.paginationOwner,
      data.scrollOwner,
      data.workspaceOwner,
    ].map((id) => ({
      accountId: id,
      createdAt: new Date(),
      id,
      password,
      providerId: "credential",
      updatedAt: new Date(),
      userId: id,
    })),
  );
  // The second Entries page contains a real unsupported stored document, followed
  // by healthy content. It must not fail the page or mount an empty writable editor.
  for (let index = 0; index < 12; index++) {
    const documentId = fixtureId(900 + index);
    await db.insert(schema.Document).values({
      id: documentId,
      user_id: data.paginationOwner,
      workspace_id: data.workspaces.paginationOwner,
    });
    await db.insert(schema.JournalEntry).values({
      date: `2020-01-${String(31 - index).padStart(2, "0")}`,
      document_id: documentId,
      user_id: data.paginationOwner,
      workspace_id: data.workspaces.paginationOwner,
    });
    await db.insert(schema.BlockNode).values({
      data: {
        content: `Pagination entry ${index + 1}`,
        type: index === 10 ? "futureBlock" : "paragraph",
      },
      document_id: documentId,
      id: fixtureId(950 + index),
      user_id: data.paginationOwner,
      workspace_id: data.workspaces.paginationOwner,
    });
  }
  // A long journal, with days of very different heights, for scrolling.
  const scrollRows = Array.from({ length: 72 }, (_, index) => {
    const documentId = fixtureId(20_000 + index);
    const blocks = documentRows(
      Array.from(
        { length: [1, 9, 3, 16, 2, 6][index % 6] ?? 1 },
        (_, line) => ({
          content: `Day ${index + 1}, line ${line + 1}. ${"Some more writing. ".repeat((index * 5 + line * 7) % 13)}`,
          id: fixtureId(30_000 + index * 100 + line),
          type: line % 4 === 3 ? "bulletListItem" : "paragraph",
        }),
      ),
    );
    return {
      blocks,
      date: new Date(Date.UTC(2018, 11, 31 - index * 2)),
      documentId,
    };
  });
  const scrollOwned = {
    user_id: data.scrollOwner,
    workspace_id: data.workspaces.scrollOwner,
  };
  await db
    .insert(schema.Document)
    .values(scrollRows.map((row) => ({ id: row.documentId, ...scrollOwned })));
  await db.insert(schema.JournalEntry).values(
    scrollRows.map((row) => ({
      date: row.date.toISOString().slice(0, 10),
      document_id: row.documentId,
      ...scrollOwned,
    })),
  );
  for (const row of scrollRows) {
    const owned = { document_id: row.documentId, ...scrollOwned };
    await db
      .insert(schema.BlockNode)
      .values(row.blocks.blocks.map((block) => ({ ...block, ...owned })));
    if (row.blocks.edges.length)
      await db
        .insert(schema.BlockEdge)
        .values(row.blocks.edges.map((edge) => ({ ...edge, ...owned })));
  }
  // A real stored long document keeps browser acceptance focused on editing,
  // scrolling and persistence instead of racing dozens of synthetic key presses.
  const longDocumentId = fixtureId(700);
  const inventoryId = fixtureId(980);
  await db.insert(schema.Document).values({
    id: inventoryId,
    user_id: data.paginationOwner,
    workspace_id: data.workspaces.paginationOwner,
  });
  await db.insert(schema.Page).values({
    document_id: inventoryId,
    id: inventoryId,
    title: "Tiptap preservation inventory",
    user_id: data.paginationOwner,
    workspace_id: data.workspaces.paginationOwner,
  });
  await db.insert(schema.TreeNode).values({
    id: inventoryId,
    node_type: "page",
    page_id: inventoryId,
    user_id: data.paginationOwner,
    workspace_id: data.workspaces.paginationOwner,
  });
  await db.insert(schema.TreeEdge).values({
    id: fixtureId(981),
    node_id: inventoryId,
    user_id: data.paginationOwner,
    workspace_id: data.workspaces.paginationOwner,
  });
  const inventory = documentRows(parityBlocks);
  for (const block of inventory.blocks)
    await db.insert(schema.BlockNode).values({
      ...block,
      document_id: inventoryId,
      user_id: data.paginationOwner,
      workspace_id: data.workspaces.paginationOwner,
    });
  await db.insert(schema.BlockEdge).values(
    inventory.edges.map((edge) => ({
      ...edge,
      document_id: inventoryId,
      user_id: data.paginationOwner,
      workspace_id: data.workspaces.paginationOwner,
    })),
  );
  const structuralId = fixtureId(982);
  await db.insert(schema.Document).values({
    id: structuralId,
    user_id: data.paginationOwner,
    workspace_id: data.workspaces.paginationOwner,
  });
  await db.insert(schema.Page).values({
    document_id: structuralId,
    id: structuralId,
    title: "Structural editing",
    user_id: data.paginationOwner,
    workspace_id: data.workspaces.paginationOwner,
  });
  await db.insert(schema.TreeNode).values({
    id: structuralId,
    node_type: "page",
    page_id: structuralId,
    user_id: data.paginationOwner,
    workspace_id: data.workspaces.paginationOwner,
  });
  await db.transaction((tx) =>
    insertEdge(
      tx,
      {
        userId: data.paginationOwner,
        workspaceId: data.workspaces.paginationOwner,
      },
      structuralId,
      { parent_node_id: null, position: "after" },
    ),
  );
  const structural = documentRows([
    {
      content: "Original heading",
      id: fixtureId(983),
      props: { level: 1 },
      type: "heading",
    },
    {
      children: [
        { content: "Existing child", id: fixtureId(985), type: "paragraph" },
      ],
      content: [
        {
          props: {
            blockId: parityBlocks[0].id,
            documentId: inventoryId,
            label: "Stored reference",
            resolutionToken: "",
            targetKind: "document",
            url: `/w/${data.workspaces.paginationOwner}/pages/${inventoryId}#block=${parityBlocks[0].id}`,
            version: 1,
          },
          type: "contentReference",
        },
      ],
      id: fixtureId(984),
      type: "paragraph",
    },
    {
      content: {
        rows: [
          tableRow("First cell", "Second cell"),
          tableRow("Third cell", "Fourth cell"),
        ],
        type: "tableContent",
      },
      id: fixtureId(987),
      type: "table",
    },
  ]);
  for (const block of structural.blocks)
    await db.insert(schema.BlockNode).values({
      ...block,
      document_id: structuralId,
      user_id: data.paginationOwner,
      workspace_id: data.workspaces.paginationOwner,
    });
  await db.insert(schema.BlockEdge).values(
    structural.edges.map((edge) => ({
      ...edge,
      document_id: structuralId,
      user_id: data.paginationOwner,
      workspace_id: data.workspaces.paginationOwner,
    })),
  );
  for (const pageNumber of [1000, 1010]) {
    const id = fixtureId(pageNumber);
    const ids = new Map(
      [983, 984, 985, 987].map((source, index) => [
        fixtureId(source),
        fixtureId(pageNumber + index + 1),
      ]),
    );
    const remap = (source: string) => {
      const target = ids.get(source);
      if (!target) throw new Error("Writing fixture block is missing");
      return target;
    };
    await db.insert(schema.Document).values({
      id,
      user_id: data.paginationOwner,
      workspace_id: data.workspaces.paginationOwner,
    });
    await db.insert(schema.Page).values({
      document_id: id,
      id,
      title: "Writing controls",
      user_id: data.paginationOwner,
      workspace_id: data.workspaces.paginationOwner,
    });
    await db.insert(schema.TreeNode).values({
      id,
      node_type: "page",
      page_id: id,
      user_id: data.paginationOwner,
      workspace_id: data.workspaces.paginationOwner,
    });
    await db.transaction((tx) =>
      insertEdge(
        tx,
        {
          userId: data.paginationOwner,
          workspaceId: data.workspaces.paginationOwner,
        },
        id,
        { parent_node_id: null, position: "after" },
      ),
    );
    for (const row of structural.blocks)
      await db.insert(schema.BlockNode).values({
        ...row,
        document_id: id,
        id: remap(row.id),
        parent_id: row.parent_id ? remap(row.parent_id) : null,
        user_id: data.paginationOwner,
        workspace_id: data.workspaces.paginationOwner,
      });
    await db.insert(schema.BlockEdge).values(
      structural.edges.map((edge) => ({
        ...edge,
        document_id: id,
        from_id: remap(edge.from_id),
        to_id: remap(edge.to_id),
        user_id: data.paginationOwner,
        workspace_id: data.workspaces.paginationOwner,
      })),
    );
  }
  await db.insert(schema.Document).values({
    id: longDocumentId,
    user_id: data.owner,
    workspace_id: data.workspaces.owner,
  });
  await db.insert(schema.JournalEntry).values({
    date: data.longJournalDate,
    document_id: longDocumentId,
    user_id: data.owner,
    workspace_id: data.workspaces.owner,
  });
  const journalBlocks = Array.from({ length: 60 }, (_, index) =>
    fixtureId(701 + index),
  );
  await db.insert(schema.BlockNode).values(
    journalBlocks.map((id, index) => ({
      data: {
        content: [
          {
            styles: {},
            text: `Paragraph ${index + 1}: a long journal entry for real editor acceptance.`,
            type: "text",
          },
        ],
        props: {},
        type: "paragraph",
      },
      document_id: longDocumentId,
      id,
      user_id: data.owner,
      workspace_id: data.workspaces.owner,
    })),
  );
  await db.insert(schema.BlockEdge).values(
    journalBlocks.slice(1).map((id, index) => ({
      document_id: longDocumentId,
      from_id: fixtureId(701 + index),
      to_id: id,
      type: "sibling" as const,
      user_id: data.owner,
      workspace_id: data.workspaces.owner,
    })),
  );
  const blockTypesId = fixtureId(3000);
  const blockTypesOwned = {
    document_id: blockTypesId,
    user_id: data.otherOwner,
    workspace_id: data.workspaces.otherOwner,
  };
  const blockTypes = documentRows(blockTypeExamples(blockTypesId));
  await db.insert(schema.Document).values({
    id: blockTypesId,
    user_id: data.otherOwner,
    workspace_id: data.workspaces.otherOwner,
  });
  await db
    .insert(schema.JournalEntry)
    .values({ date: data.blockTypesDate, ...blockTypesOwned });
  await db
    .insert(schema.BlockNode)
    .values(blockTypes.blocks.map((row) => ({ ...row, ...blockTypesOwned })));
  await db
    .insert(schema.BlockEdge)
    .values(blockTypes.edges.map((row) => ({ ...row, ...blockTypesOwned })));
  // The server's copy of the notes that a device has unsent edits of.
  for (const note of unsentEdits.notes) {
    const owned = {
      document_id: note.documentId,
      user_id: data.otherOwner,
      workspace_id: data.workspaces.otherOwner,
    };
    const reader = openReplica({
      definition: journlDocument,
      update: Buffer.from(note.state, "base64"),
    });
    const rows = documentRows(reader.blocks());
    reader.destroy();
    await db.insert(schema.Document).values({
      id: note.documentId,
      user_id: data.otherOwner,
      workspace_id: data.workspaces.otherOwner,
    });
    await db.insert(schema.JournalEntry).values({ date: note.date, ...owned });
    await db
      .insert(schema.BlockNode)
      .values(rows.blocks.map((row) => ({ ...row, ...owned })));
    if (rows.edges.length)
      await db
        .insert(schema.BlockEdge)
        .values(rows.edges.map((row) => ({ ...row, ...owned })));
    await db.insert(schema.DocumentCollaboration).values({
      document_id: note.documentId,
      revision: note.revision,
      state: note.state,
      structure_revision: note.structureRevision,
    });
  }
  for (const number of [2700, 2701]) {
    const id = fixtureId(number);
    await db
      .insert(schema.Document)
      .values({ id, user_id: data.owner, workspace_id: data.workspaces.owner });
    await db.insert(schema.Page).values({
      document_id: id,
      id,
      title: "Collaborative writing",
      user_id: data.owner,
      workspace_id: data.workspaces.owner,
    });
    await db.insert(schema.BlockNode).values({
      data: { content: "Original paragraph", type: "paragraph" },
      document_id: id,
      id,
      user_id: data.owner,
      workspace_id: data.workspaces.owner,
    });
  }

  const notes = Array.from({ length: 28 }, (_, n) => fixtureId(n + 1));
  await db.insert(schema.Document).values(
    notes.map((id) => ({
      id,
      user_id: data.owner,
      workspace_id: data.workspaces.owner,
    })),
  );
  await db.insert(schema.Page).values(
    notes.map((id, n) => ({
      document_id: id,
      id,
      title: `Browser note ${String(n + 1).padStart(2, "0")}`,
      user_id: data.owner,
      workspace_id: data.workspaces.owner,
    })),
  );
  await db.insert(schema.BlockNode).values(
    notes.map((id, n) => ({
      data: {
        content: [{ text: `Authored passage ${n + 1}`, type: "text" }],
        props: {},
        type: "paragraph",
      },
      document_id: id,
      id: fixtureId(n + 101),
      user_id: data.owner,
      workspace_id: data.workspaces.owner,
    })),
  );
  await db.insert(schema.BlockSearchText).values(
    notes.map((id, n) => ({
      block_id: fixtureId(n + 101),
      document_id: id,
      search_text: `Authored passage ${n + 1}`,
      user_id: data.owner,
      workspace_id: data.workspaces.owner,
    })),
  );
  await db.insert(schema.DocumentReference).values({
    id: fixtureId(201),
    occurrence_path: "/0",
    presentation: "link",
    source_block_id: fixtureId(101),
    source_document_id: fixtureId(1),
    target_document_id: fixtureId(2),
    target_key: `document:${notes[1]}`,
    target_kind: "document",
    user_id: data.owner,
    workspace_id: data.workspaces.owner,
  });
  for (const [workspaceId, snapshot] of [
    [data.workspaces.owner, fixtureId(301)],
    [data.workspaces.otherOwner, fixtureId(302)],
  ] as const) {
    await db.insert(schema.ExploreSnapshot).values({
      algorithm_version: ALGORITHM_VERSION,
      id: snapshot,
      source_revision: 1,
      workspace_id: workspaceId,
    });
    await db.insert(schema.ExploreState).values({
      active_snapshot_id: snapshot,
      published_revision: 1,
      source_revision: 1,
      workspace_id: workspaceId,
    });
  }
  await db.insert(schema.ExploreCluster).values({
    id: data.cluster,
    manual_name: "Browser thread",
    workspace_id: data.workspaces.owner,
  });
  await db.insert(schema.ExploreClusterSnapshot).values({
    cluster_id: data.cluster,
    generated_name: "Browser note 01",
    primary_count: 2,
    related_count: 0,
    representatives: notes.slice(0, 2),
    snapshot_id: fixtureId(301),
    source_count: 0,
    workspace_id: data.workspaces.owner,
  });
  await db.insert(schema.ExploreClusterMember).values(
    notes.slice(0, 2).map((id) => ({
      cluster_id: data.cluster,
      document_id: id,
      evidence_ids: [fixtureId(201)],
      role: "primary",
      snapshot_id: fixtureId(301),
      workspace_id: data.workspaces.owner,
    })),
  );
  await db.insert(schema.Folder).values({
    id: fixtureId(401),
    name: "Browser folder",
    user_id: data.owner,
    workspace_id: data.workspaces.owner,
  });
  await db.insert(schema.TreeNode).values({
    folder_id: fixtureId(401),
    id: fixtureId(401),
    node_type: "folder",
    user_id: data.owner,
    workspace_id: data.workspaces.owner,
  });
  await db.insert(schema.TreeNode).values(
    notes.map((id) => ({
      id,
      node_type: "page" as const,
      page_id: id,
      user_id: data.owner,
      workspace_id: data.workspaces.owner,
    })),
  );
  await db.insert(schema.TreeEdge).values({
    id: fixtureId(501),
    node_id: fixtureId(401),
    user_id: data.owner,
    workspace_id: data.workspaces.owner,
  });
  for (const id of notes)
    await db.transaction((tx) =>
      insertEdge(
        tx,
        { userId: data.owner, workspaceId: data.workspaces.owner },
        id,
        { parent_node_id: fixtureId(401), position: "after" },
      ),
    );

  // Dedicated native-schema workspace for approved shell captures. Other suites
  // retain their original owner, tree ordering, titles and persistence fixtures.
  const workspaceOwner = data.workspaceOwner;
  await db.insert(schema.Subscription).values({
    id: "workspace-review-subscription",
    periodEnd: new Date("2099-01-01"),
    periodStart: new Date("2026-01-01"),
    planName: "browser-pro",
    referenceId: workspaceOwner,
    status: "active",
  });
  for (const [number, name] of [
    [1601, "Projects"],
    [1602, "Recipes"],
    [1603, "References"],
    [1604, "Random notes"],
  ] as const) {
    const id = fixtureId(number);
    await db.insert(schema.Folder).values({
      id,
      name,
      user_id: workspaceOwner,
      workspace_id: data.workspaces.workspaceOwner,
    });
    await db.insert(schema.TreeNode).values({
      folder_id: id,
      id,
      node_type: "folder",
      user_id: workspaceOwner,
      workspace_id: data.workspaces.workspaceOwner,
    });
    await db.transaction((tx) =>
      insertEdge(
        tx,
        {
          userId: data.workspaceOwner,
          workspaceId: data.workspaces.workspaceOwner,
        },
        id,
        { parent_node_id: null, position: "after" },
      ),
    );
  }
  // The Pages screen orders rows by recency: garden first, seed notes last.
  for (const [number, title, parent, updated] of [
    [1610, "Small balcony garden", 1601, "2026-11-21T10:00:00Z"],
    [1612, "Lemon & herb lentils", 1602, "2026-11-21T08:00:00Z"],
    [1613, "Useful growing notes", 1603, "2026-11-20T18:00:00Z"],
    [1611, "Kitchen shelf build", 1601, "2026-11-20T12:00:00Z"],
    [1614, "Weekend market list", 1604, "2026-11-19T09:00:00Z"],
    [1615, "Pantry shortcuts", 1602, "2026-11-18T14:00:00Z"],
    [1616, "Seed packet notes", 1603, "2026-11-17T11:00:00Z"],
  ] as const) {
    const id = fixtureId(number);
    await db.insert(schema.Document).values({
      id,
      user_id: workspaceOwner,
      workspace_id: data.workspaces.workspaceOwner,
    });
    await db.insert(schema.Page).values({
      document_id: id,
      id,
      title,
      updated_at: updated,
      user_id: workspaceOwner,
      workspace_id: data.workspaces.workspaceOwner,
    });
    await db.insert(schema.TreeNode).values({
      id,
      node_type: "page",
      page_id: id,
      user_id: workspaceOwner,
      workspace_id: data.workspaces.workspaceOwner,
    });
    await db.transaction((tx) =>
      insertEdge(
        tx,
        {
          userId: data.workspaceOwner,
          workspaceId: data.workspaces.workspaceOwner,
        },
        id,
        { parent_node_id: fixtureId(parent), position: "after" },
      ),
    );
    const texts =
      number === 1610
        ? [
            "A working plan for a narrow east-facing balcony, with room for herbs, salads, and a chair by the rail.",
            "What fits",
            "The balcony gets direct sun from about 8 to 11 a.m. Keep the walkway clear and use two rail planters plus one floor pot near the warm wall.",
            "This week",
            "Measure rail depth and check bracket clearance",
            "Pick up two shallow rail planters and saucers",
            "Start parsley and cut-and-come-again lettuce",
          ]
        : [
            number === 1613
              ? "Wait until nights stay above 13 °C before setting out basil."
              : "Synthetic workspace reference.",
          ];
    const rows = documentRows(
      texts.map((content, index) => ({
        content,
        id: fixtureId(number * 10 + index),
        type: "paragraph" as const,
      })),
    );
    await db.insert(schema.BlockNode).values(
      rows.blocks.map((row) => ({
        ...row,
        document_id: id,
        user_id: workspaceOwner,
        workspace_id: data.workspaces.workspaceOwner,
      })),
    );
    if (rows.edges.length)
      await db.insert(schema.BlockEdge).values(
        rows.edges.map((row) => ({
          ...row,
          document_id: id,
          user_id: workspaceOwner,
          workspace_id: data.workspaces.workspaceOwner,
        })),
      );
  }
  await storeValues(db);
  // Historical provider errors reproduce restored-history validation failures.
  // Seed only this disposable database, never an application database.
  const chatStore = new PostgresStore({
    connectionString: container.getConnectionUri(),
    id: "browser-chat-history",
    schemaName: MASTRA_SCHEMA,
  });
  try {
    const memory = new Memory({
      options: {
        generateTitle: false,
        semanticRecall: false,
        workingMemory: { enabled: false },
      },
      storage: chatStore,
    });
    const threadId = `journl:${data.owner}`;
    await memory.createThread({ resourceId: data.owner, threadId });
    await memory.saveMessages({
      messages: Array.from({ length: 81 }, (_, index) => ({
        content: {
          format: 2 as const,
          parts:
            index === 80
              ? [
                  {
                    error: {
                      message: "Synthetic historical provider failure",
                      name: "Error",
                    },
                    type: "error" as const,
                  },
                ]
              : [{ text: `Legacy message ${index}`, type: "text" as const }],
        },
        createdAt: new Date(1700000000000 + index),
        id: `legacy-history-${index}`,
        resourceId: data.owner,
        role:
          index % 2 || index === 80
            ? ("assistant" as const)
            : ("user" as const),
        threadId,
        type: "text" as const,
      })),
    });
  } finally {
    await chatStore.close();
  }

  const require = createRequire(import.meta.url);
  child = spawn(
    process.execPath,
    [
      require.resolve("next/dist/bin/next"),
      serverMode === "build" ? "start" : "dev",
      "--hostname",
      server.hostname,
      "--port",
      server.port,
      // `next dev` has no such option.
      ...(serverMode === "build"
        ? ["--keepAliveTimeout", String(KEEP_ALIVE_MS)]
        : []),
    ],
    {
      env: {
        // biome-ignore lint/style/noProcessEnv: Preserve runtime PATH while replacing every application credential below.
        ...process.env,
        // Always the stand-in, so tests never pay for a model call.
        AI_GATEWAY_API_KEY: "unused",
        AI_GATEWAY_URL: aiGateway.url,
        AUTH_DEV_ORIGINS: "",
        AUTH_DEV_PROXY_URL: "",
        AUTH_GITHUB_ID: "fixture",
        AUTH_GITHUB_SECRET: "fixture",
        AUTH_GOOGLE_ID: "fixture",
        AUTH_GOOGLE_SECRET: "fixture",
        // Tests sign in far more often than production's rate limit allows.
        AUTH_RATE_LIMIT: "off",
        AUTH_SECRET: "disposable-browser-auth-secret-at-least-32-characters",
        CI: "1",
        CRON_SECRET: "disposable-browser-cron-secret",
        NEXT_TELEMETRY_DISABLED: "1",
        NODE_ENV: serverMode === "build" ? "production" : "development",
        POSTGRES_LISTEN_URL: container.getConnectionUri(),
        POSTGRES_SSL_MODE: "disable",
        POSTGRES_URL: container.getConnectionUri(),
        PUBLIC_WEB_URL: `http://${server.hostname}:${server.port}`,
        STRIPE_SECRET_KEY: "sk_test_placeholder_for_build",
        STRIPE_WEBHOOK_SECRET: "whsec_build_placeholder",
        VERCEL_BRANCH_URL: "",
        VERCEL_DEPLOYMENT_ID: "",
        VERCEL_ENV: "development",
        VERCEL_PROJECT_PRODUCTION_URL: "",
        VERCEL_URL: "",
        WORKFLOW_LOCAL_BASE_URL: `http://${server.hostname}:${server.port}`,
        WORKFLOW_LOCAL_DATA_DIR: workflowDataDir,
        WORKFLOW_TARGET_WORLD: "local",
      },
      stdio: "inherit",
    },
  );
  const [code, signal] = await once(child, "exit");
  if (!stopping) {
    process.stderr.write(
      `Browser test server exited unexpectedly (code: ${String(code)}, signal: ${String(signal)})\n`,
    );
    process.exitCode = typeof code === "number" && code !== 0 ? code : 1;
  }
} finally {
  await cleanup();
}
