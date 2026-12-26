import { randomUUID } from "node:crypto";
import {
  BlockNode,
  BlockSearchText,
  Document,
  JournalEntry,
  Page,
  Plan,
  Price,
  Subscription,
  UsageAggregate,
  UsagePeriod,
  user,
  Workspace,
  WorkspaceMember,
} from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { initTRPC } from "@trpc/server";
import { embed } from "ai";
import { expect, test, vi } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";
import type { TRPCContext } from "../trpc";
import { notesRouter } from "./notes";

vi.mock("~/env", () => ({ env: { AI_GATEWAY_API_KEY: "unused" } }));
vi.mock("../trpc", async () => {
  const { initTRPC } = await import("@trpc/server");
  return {
    protectedProcedure: initTRPC.context<TRPCContext>().create().procedure,
  };
});
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  embed: vi.fn(),
}));

const { db } = createPostgresFixture({
  BlockNode,
  BlockSearchText,
  Document,
  JournalEntry,
  Page,
  Plan,
  Price,
  Subscription,
  UsageAggregate,
  UsagePeriod,
  user,
  Workspace,
  WorkspaceMember,
});

test("search returns text matches without calling embeddings when AI quota is exhausted", async () => {
  const owner = "notes-search-owner";
  const workspaceId = crypto.randomUUID();
  const otherWorkspaceId = crypto.randomUUID();
  const documentId = randomUUID();
  const pageId = randomUUID();
  const blockId = randomUUID();
  const content = "Work plans for this week";

  await db.insert(user).values({
    email: "search-owner@example.invalid",
    id: owner,
    name: "Search owner",
  });
  await createWorkspace(db, {
    icon: "House",
    id: workspaceId,
    name: "Personal",
    owner_id: owner,
  });
  await db.insert(Plan).values({
    displayName: "Free",
    id: "free",
    name: "free",
    quota: 0,
  });
  await db
    .insert(Document)
    .values({ id: documentId, user_id: owner, workspace_id: workspaceId });
  await db.insert(Page).values({
    document_id: documentId,
    id: pageId,
    title: "Weekly plan",
    user_id: owner,
    workspace_id: workspaceId,
  });
  await db.insert(BlockNode).values({
    data: { content, props: {}, type: "paragraph" },
    document_id: documentId,
    id: blockId,
    user_id: owner,
    workspace_id: workspaceId,
  });
  await db.insert(BlockSearchText).values({
    block_id: blockId,
    document_id: documentId,
    search_text: content,
    user_id: owner,
    workspace_id: workspaceId,
  });

  const caller = initTRPC
    .context<TRPCContext>()
    .create()
    .router(notesRouter)
    .createCaller({
      db,
      session: { user: { id: owner } },
      workspaceId,
    } as TRPCContext);

  // The same words in another workspace only show up when searching them all.
  await createWorkspace(db, {
    icon: "House",
    id: otherWorkspaceId,
    name: "Other",
    owner_id: owner,
  });
  const [elsewhere] = await db
    .insert(Document)
    .values({ user_id: owner, workspace_id: otherWorkspaceId })
    .returning();
  if (!elsewhere) throw new Error("Missing document");
  await db.insert(JournalEntry).values({
    date: "2026-12-19",
    document_id: elsewhere.id,
    user_id: owner,
    workspace_id: otherWorkspaceId,
  });
  const [block] = await db
    .insert(BlockNode)
    .values({
      data: { content: "Work", props: {}, type: "paragraph" },
      document_id: elsewhere.id,
      id: randomUUID(),
      user_id: owner,
      workspace_id: otherWorkspaceId,
    })
    .returning();
  if (!block) throw new Error("Missing block");
  await db.insert(BlockSearchText).values({
    block_id: block.id,
    document_id: elsewhere.id,
    search_text: "Work",
    user_id: owner,
    workspace_id: otherWorkspaceId,
  });

  const everywhere = await caller.getSimilarNotes({
    query: "work",
    readFrom: "all",
  });
  expect(everywhere.notes.map((note) => note.workspaceId).sort()).toEqual(
    [workspaceId, otherWorkspaceId].sort(),
  );
  await expect(
    caller.getSimilarNotes({
      query: "work",
      readFrom: [workspaceId, crypto.randomUUID()],
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(
    caller.getSimilarNotes({ query: "work" }),
  ).resolves.toMatchObject({
    aiUsageLimitReached: true,
    notes: [{ content, header: "Weekly plan", id: pageId, type: "page" }],
  });
  expect(embed).not.toHaveBeenCalled();
});
