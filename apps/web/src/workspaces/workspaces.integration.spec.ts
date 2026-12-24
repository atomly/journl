import * as schema from "@acme/db/schema";
import { beforeEach, expect, test, vi } from "vitest";
import { documentProtocol } from "~/documents/protocol";
import { createPostgresFixture } from "~/testing/postgres";
import { documentRouter } from "~/trpc/procedures/document";
import { journalRouter } from "~/trpc/procedures/journal";
import { pagesRouter } from "~/trpc/procedures/pages";
import { referenceEmbedProcedures } from "~/trpc/procedures/reference-embed-procedures";
import { referenceSearchProcedures } from "~/trpc/procedures/reference-search-procedures";
import { treeRouter } from "~/trpc/procedures/tree";
import { workspaceRouter } from "~/trpc/procedures/workspace";
import { createTRPCRouter, type TRPCContext } from "~/trpc/trpc";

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
  references: { ...referenceSearchProcedures, ...referenceEmbedProcedures },
  tree: treeRouter,
  workspace: workspaceRouter,
});
function caller(workspaceId: string, account = "sam") {
  return router.createCaller({
    db,
    headers: new Headers({ "x-workspace-id": workspaceId }),
    session: { user: { id: account } },
  } as TRPCContext);
}
const personal = caller("sam");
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
});
test("initialization converges, order belongs to the account and the last workspace cannot be deleted", async () => {
  const lists = await Promise.all([
    personal.workspace.list(),
    personal.workspace.list(),
  ]);
  expect(lists[0]).toEqual(lists[1]);
  expect(lists[0]).toMatchObject([{ id: "sam", name: "Personal" }]);
  const work = await createWork();
  await personal.workspace.reorder({ ids: [work.id, "sam"] });
  expect((await personal.workspace.list()).map((item) => item.id)).toEqual([
    work.id,
    "sam",
  ]);
  await expect(
    personal.workspace.reorder({ ids: [work.id, work.id] }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(
    personal.workspace.remove({ id: "sam", name: "Wrong" }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await personal.workspace.remove({ id: "sam", name: "Personal" });
  await expect(
    personal.workspace.remove({ id: work.id, name: "Work" }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await personal.workspace.list()).toMatchObject([{ id: work.id }]);
});
test("one journal date per workspace, and no cross-account access by forged header", async () => {
  const work = await createWork();
  const date = { date: "2026-12-19", protocol: documentProtocol };
  const first = await personal.journal.open(date);
  const second = await caller(work.id).journal.open(date);
  expect(first.documentId).not.toBe(second.documentId);
  expect((await personal.journal.open(date)).documentId).toBe(first.documentId);
  await expect(caller(work.id, "pat").journal.open(date)).rejects.toMatchObject(
    { code: "NOT_FOUND" },
  );
});
test("concurrent deletes leave one accessible workspace", async () => {
  const work = await createWork();
  const results = await Promise.allSettled([
    personal.workspace.remove({ id: "sam", name: "Personal" }),
    personal.workspace.remove({ id: work.id, name: "Work" }),
  ]);
  expect(
    results.filter((result) => result.status === "fulfilled"),
  ).toHaveLength(1);
  expect(await personal.workspace.list()).toHaveLength(1);
});
