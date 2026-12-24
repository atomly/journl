import { randomUUID } from "node:crypto";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { embed, embedMany } from "ai";
import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";
import { journalRouter } from "~/trpc/procedures/journal";
import { notesRouter } from "~/trpc/procedures/notes";
import { pagesRouter } from "~/trpc/procedures/pages";
import { createTRPCRouter, type TRPCContext } from "~/trpc/trpc";
import { runDocumentEmbedding } from "~/workflows/document-embedding";

const database = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@acme/db/client", () => ({
  get db() {
    return database.current;
  },
}));
vi.mock("~/env", () => ({ env: { AI_GATEWAY_API_KEY: "unused" } }));
vi.mock("~/usage/guards", () => ({ checkUsageQuota: vi.fn() }));
vi.mock("@acme/db/usage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@acme/db/usage")>()),
  getUsageQuota: vi.fn(async () => ({ canUse: true })),
}));
vi.mock("~/workflows/model-usage", () => ({ startModelUsage: vi.fn() }));
vi.mock("workflow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("workflow")>()),
  sleep: vi.fn(),
}));
vi.mock("workflow/api", () => ({ start: vi.fn() }));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  embed: vi.fn(),
  embedMany: vi.fn(),
}));

const { db } = createPostgresFixture(schema);
database.current = db;

const owner = "sam";
const workspaceId = crypto.randomUUID();
const caller = createTRPCRouter({
  journal: journalRouter,
  notes: notesRouter,
  pages: pagesRouter,
}).createCaller({
  db,
  headers: new Headers(),
  session: { user: { id: owner } },
  workspaceId,
} as TRPCContext);

/** A unit vector whose similarity to the query is `similarity`. */
function vectorLike(similarity: number) {
  const vector = new Array<number>(1536).fill(0);
  vector[0] = similarity;
  vector[1] = Math.sqrt(1 - similarity ** 2);
  return vector;
}

/** Save a document and embed it with the real workflow. */
async function writeDocument(content: string) {
  const [document] = await db
    .insert(schema.Document)
    .values({ user_id: owner, workspace_id: workspaceId })
    .returning();
  if (!document) throw new Error("Missing document");
  await db.insert(schema.BlockNode).values({
    data: { content, props: {}, type: "paragraph" },
    document_id: document.id,
    id: randomUUID(),
    user_id: owner,
    workspace_id: workspaceId,
  });
  await db.insert(schema.DocumentEmbeddingOutbox).values({
    document_id: document.id,
    document_updated_at: document.updated_at,
    due_at: "2026-01-01T00:00:00Z",
  });
  await expect(
    runDocumentEmbedding({ documentId: document.id }),
  ).resolves.toMatchObject({ status: "completed" });
  return document.id;
}

/** Add a vector from another model that looks like a perfect match. */
async function addOtherModel(documentId: string) {
  await db.insert(schema.DocumentEmbedding).values({
    chunk_id: 1,
    chunk_markdown_text: "Another model",
    chunk_raw_text: "Another model",
    document_id: documentId,
    metadata: { documentTitle: "", excerptKeywords: "", sectionSummary: "" },
    model: "example/another-model",
    user_id: owner,
    vector: vectorLike(1),
    workspace_id: workspaceId,
  });
}

beforeEach(async () => {
  vi.mocked(embed).mockResolvedValue({
    embedding: vectorLike(1),
  } as Awaited<ReturnType<typeof embed>>);
  vi.mocked(embedMany).mockImplementation(
    async ({ values }) =>
      ({
        embeddings: values.map(() => vectorLike(0.6)),
        usage: { tokens: 1 },
      }) as Awaited<ReturnType<typeof embedMany>>,
  );
  await db.delete(schema.user);
  await db
    .insert(schema.user)
    .values({ email: "sam@example.invalid", id: owner, name: "Sam" });
  await createWorkspace(db, {
    icon: "House",
    id: workspaceId,
    name: "Personal",
    owner_id: owner,
  });
});

test("every search only compares vectors from the current model", async () => {
  const page = await writeDocument("Plans for the garden");
  await db.insert(schema.Page).values({
    document_id: page,
    title: "Garden",
    user_id: owner,
    workspace_id: workspaceId,
  });
  const entry = await writeDocument("Planted the garden");
  await db.insert(schema.JournalEntry).values({
    date: "2026-12-24",
    document_id: entry,
    user_id: owner,
    workspace_id: workspaceId,
  });

  const [stored] = await db
    .select({ model: schema.DocumentEmbedding.model })
    .from(schema.DocumentEmbedding)
    .where(eq(schema.DocumentEmbedding.document_id, page));
  expect(stored).toEqual({ model: "openai/text-embedding-3-small" });

  await addOtherModel(page);
  await addOtherModel(entry);

  // No word of the query is in the notes, so only their vectors can match.
  const query = "horticulture";
  const pages = await caller.pages.getRelevantPages({ query });
  expect(pages).toMatchObject([
    { chunk_markdown_text: "Plans for the garden", document_id: page },
  ]);
  const entries = await caller.journal.getRelevantEntries({ query });
  expect(entries).toMatchObject([
    { chunk_markdown_text: "Planted the garden", document_id: entry },
  ]);
  const { notes } = await caller.notes.getSimilarNotes({ query });
  expect(notes.map(({ content }) => content).sort()).toEqual([
    "Plans for the garden",
    "Planted the garden",
  ]);
  for (const { similarity } of [...pages, ...entries, ...notes])
    expect(similarity).toBeCloseTo(0.6);

  // Notes that only another model has embedded are left out.
  await db
    .delete(schema.DocumentEmbedding)
    .where(eq(schema.DocumentEmbedding.model, "openai/text-embedding-3-small"));
  expect(await caller.pages.getRelevantPages({ query })).toEqual([]);
  expect(await caller.journal.getRelevantEntries({ query })).toEqual([]);
  expect((await caller.notes.getSimilarNotes({ query })).notes).toEqual([]);
});
