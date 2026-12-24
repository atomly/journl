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
} from "@acme/db/schema";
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
});

test("search returns text matches without calling embeddings when AI quota is exhausted", async () => {
  const owner = "notes-search-owner";
  const documentId = randomUUID();
  const pageId = randomUUID();
  const blockId = randomUUID();
  const content = "Work plans for this week";

  await db.insert(user).values({
    email: "search-owner@example.invalid",
    id: owner,
    name: "Search owner",
  });
  await db.insert(Plan).values({
    displayName: "Free",
    id: "free",
    name: "free",
    quota: 0,
  });
  await db.insert(Document).values({ id: documentId, user_id: owner });
  await db.insert(Page).values({
    document_id: documentId,
    id: pageId,
    title: "Weekly plan",
    user_id: owner,
  });
  await db.insert(BlockNode).values({
    data: { content, props: {}, type: "paragraph" },
    document_id: documentId,
    id: blockId,
    user_id: owner,
  });
  await db.insert(BlockSearchText).values({
    block_id: blockId,
    document_id: documentId,
    search_text: content,
    user_id: owner,
  });

  const caller = initTRPC
    .context<TRPCContext>()
    .create()
    .router(notesRouter)
    .createCaller({ db, session: { user: { id: owner } } } as TRPCContext);

  await expect(
    caller.getSimilarNotes({ query: "work" }),
  ).resolves.toMatchObject({
    aiUsageLimitReached: true,
    notes: [{ content, header: "Weekly plan", id: pageId, type: "page" }],
  });
  expect(embed).not.toHaveBeenCalled();
});
