import { randomUUID } from "node:crypto";
import { eq } from "@acme/db";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { initTRPC } from "@trpc/server";
import { beforeEach, expect, test, vi } from "vitest";
import { mention, words } from "~/testing/browser/document-writer";
import { createPostgresFixture } from "~/testing/postgres";
import { journalRouter } from "~/trpc/procedures/journal";
import { pagesRouter } from "~/trpc/procedures/pages";
import { referencesRouter } from "~/trpc/procedures/references";
import type { TRPCContext } from "~/trpc/trpc";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("~/env", () => ({ env: { PUBLIC_WEB_URL: "https://journl.example" } }));
vi.mock("~/workflows/document-embedding", () => ({
  startDocumentEmbedding: vi.fn(),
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

const { db, client } = createPostgresFixture(schema);
const READER = "known-references-reader";
const STRANGER = "known-references-stranger";
/** The workspace that each account starts with. */
const HOMES = { [READER]: randomUUID(), [STRANGER]: randomUUID() };
const WORK = randomUUID();
const t = initTRPC.context<TRPCContext>().create();
const caller = t
  .router({
    journal: t.router(journalRouter),
    pages: t.router(pagesRouter),
    references: t.router(referencesRouter),
  })
  .createCaller({
    db,
    session: { user: { id: READER } },
    workspaceId: HOMES[READER],
  } as TRPCContext);

beforeEach(async () => {
  await client.unsafe('TRUNCATE "user" CASCADE');
  for (const id of [READER, STRANGER] as const) {
    await db
      .insert(schema.user)
      .values({ email: `${id}@example.invalid`, id, name: id });
    await createWorkspace(db, {
      icon: "House",
      id: HOMES[id],
      name: "Personal",
      owner_id: id,
    });
  }
  await createWorkspace(db, {
    icon: "Briefcase",
    id: WORK,
    name: "Work",
    owner_id: READER,
  });
});

async function addNote(
  note: { title: string } | { date: string },
  {
    owner = READER,
    workspace = HOMES[owner],
  }: { owner?: keyof typeof HOMES; workspace?: string } = {},
) {
  const documentId = randomUUID();
  const blockId = randomUUID();
  const owned = {
    document_id: documentId,
    user_id: owner,
    workspace_id: workspace,
  };
  await db
    .insert(schema.Document)
    .values({ id: documentId, user_id: owner, workspace_id: workspace });
  const id = randomUUID();
  if ("title" in note)
    await db.insert(schema.Page).values({ ...owned, id, title: note.title });
  else
    await db.insert(schema.JournalEntry).values({ ...owned, date: note.date });
  await db.insert(schema.BlockNode).values({
    ...owned,
    data: { content: "Private words", props: {}, type: "paragraph" },
    id: blockId,
  });
  return { blockId, documentId, id };
}

/** Save the row that a chip in `source` has. */
async function refer(
  source: { blockId: string; documentId: string },
  target: { documentId: string },
  {
    blockId,
    presentation = "badge",
  }: {
    blockId?: string;
    presentation?: "card" | "embed" | "link" | "badge";
  } = {},
) {
  await db.insert(schema.DocumentReference).values({
    occurrence_path: `/content/${randomUUID()}`,
    presentation,
    source_block_id: source.blockId,
    source_document_id: source.documentId,
    target_block_id: blockId,
    target_document_id: target.documentId,
    target_key: `document:${target.documentId}`,
    target_kind: "document",
    user_id: READER,
    workspace_id: HOMES[READER],
  });
}

const unavailable = {
  status: "unavailable",
  unavailableReason: "target-unavailable",
};

test("a page comes with the names of the notes it refers to", async () => {
  const source = await addNote({ title: "Plan" });
  const page = await addNote({ title: "Small balcony garden" });
  const entry = await addNote({ date: "2026-04-10" });
  const work = await addNote({ title: "Budget" }, { workspace: WORK });
  await refer(source, page);
  await refer(source, page, { presentation: "card" });
  await refer(source, page, { blockId: page.blockId });
  await refer(source, entry);
  await refer(source, work, { presentation: "embed" });
  // A plain link shows its own text.
  await refer(source, await addNote({ title: "Linked" }), {
    presentation: "link",
  });

  const { references } = (await caller.pages.getById({ id: source.id })) ?? {};
  expect(references?.items).toHaveLength(4);
  const named = (documentId: string, blockId?: string) =>
    references?.items.find(
      ({ target }) =>
        target.documentId === documentId && target.blockId === blockId,
    )?.preview;
  const url = `https://journl.example/w/${HOMES[READER]}`;
  expect(named(page.documentId)).toMatchObject({
    href: `${url}/pages/${page.id}`,
    kind: "page",
    status: "ready",
    title: "Small balcony garden",
  });
  expect(named(page.documentId)?.workspace).toBeUndefined();
  expect(named(page.documentId, page.blockId)?.href).toBe(
    `${url}/pages/${page.id}#block=${page.blockId}`,
  );
  expect(named(entry.documentId)).toMatchObject({
    href: `${url}/journal/2026-04-10`,
    kind: "journal",
    title: "2026-04-10",
  });
  expect(named(work.documentId)).toMatchObject({
    title: "Budget",
    workspace: { icon: "Briefcase", name: "Work" },
  });
});

test("names say the same as the previews that load later", async () => {
  const source = await addNote({ title: "Plan" });
  const page = await addNote({ title: "Garden" });
  const work = await addNote({ title: "Budget" }, { workspace: WORK });
  await refer(source, page);
  await refer(source, work);
  const { references } = (await caller.pages.getById({ id: source.id })) ?? {};
  const { items } = await caller.references.getPreviews({
    targets: [page, work].map(({ documentId }) => ({
      documentId,
      kind: "document" as const,
    })),
  });
  for (const { preview, target } of items) {
    const known = references?.items.find(
      (item) =>
        target.kind === "document" &&
        item.target.documentId === target.documentId,
    );
    expect(preview).toMatchObject(known?.preview ?? {});
    expect(known).toBeDefined();
  }
});

test("a note that the person cannot open keeps its name to itself", async () => {
  const source = await addNote({ title: "Plan" });
  const secret = await addNote({ title: "Secret plans" }, { owner: STRANGER });
  const page = await addNote({ title: "Garden" });
  await refer(source, secret);
  await refer(source, page, { blockId: randomUUID() });
  await refer(source, { documentId: randomUUID() });

  const { references } = (await caller.pages.getById({ id: source.id })) ?? {};
  expect(references?.items.map(({ preview }) => preview)).toEqual([
    unavailable,
    unavailable,
    unavailable,
  ]);
  const everything = JSON.stringify([
    references,
    await caller.pages.getById({ id: source.id }),
  ]);
  expect(everything).not.toContain("Secret");
  expect(everything).not.toContain(STRANGER);
});

test("journal days and embedded notes come with names too", async () => {
  const garden = await addNote({ title: "Garden" });
  const first = await addNote({ date: "2026-04-10" });
  const second = await addNote({ date: "2026-04-11" });
  await addNote({ date: "2026-04-12" });
  await refer(first, garden);
  await refer(second, first);

  const feed = await caller.journal.getFeed({ around: "2026-04-11" });
  const titles = feed.entries.map(({ date, references }) => [
    date,
    references?.items.map(({ preview }) => preview.title),
  ]);
  expect(titles).toEqual([
    ["2026-04-12", undefined],
    ["2026-04-11", ["2026-04-10"]],
    ["2026-04-10", ["Garden"]],
  ]);
  const day = await caller.journal.getByDate({ date: "2026-04-10" });
  expect(day.references?.items[0]?.preview.title).toBe("Garden");

  const embed = await caller.references.getEmbedContent({
    targets: [{ documentId: first.documentId }],
  });
  expect(embed.items[0]?.references?.items[0]?.preview.title).toBe("Garden");
});

test("the line under a backlink has the names of the notes in it", async () => {
  const target = await addNote({ title: "Lisbon" });
  const day = await addNote({ date: "2026-12-18" }, { workspace: WORK });
  const secret = await addNote({ title: "Secret" }, { owner: STRANGER });
  const source = await addNote({ title: "Plan" });
  await refer(source, target);
  await db
    .update(schema.BlockNode)
    .set({
      data: {
        content: [
          mention({ documentId: target.documentId }),
          words(" on "),
          mention({ documentId: day.documentId }),
          words(", not "),
          mention({ documentId: secret.documentId }),
        ],
        props: {},
        type: "paragraph",
      },
    })
    .where(eq(schema.BlockNode.id, source.blockId));

  const { items } = await caller.references.listBacklinks({
    documentId: target.documentId,
  });

  expect(items[0]?.snippets[0]?.snippet).toBe(
    "Lisbon on December 18, 2026, not Referenced note",
  );
});
