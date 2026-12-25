import { initTRPC } from "@trpc/server";
import { expect, test, vi } from "vitest";
import type { TRPCContext } from "../trpc";
import { journalRouter } from "./journal";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("~/env", () => ({ env: { PUBLIC_WEB_URL: "https://journl.example" } }));

vi.mock("../../workflows/document-embedding", () => ({
  startDocumentEmbedding: vi.fn(),
}));
vi.mock("../trpc", async () => {
  const { initTRPC } = await import("@trpc/server");
  const t = initTRPC.context<TRPCContext>().create();
  return {
    protectedProcedure: t.procedure,
    usageGuard: t.middleware(({ next }) => next()),
  };
});

vi.mock("../../explore/dispatch", () => ({
  dispatchExploreRefresh: vi.fn(),
}));

const v1 = "2026-09-29 12:00:00.000001+00";
const metadata = {
  created_at: v1,
  date: "2026-09-29",
  document_id: "b196fb5d-6e49-4fe6-8184-85165f595097",
  id: "3c469dbd-6b5c-4cbd-ac7d-9481849bd0ce",
  updated_at: v1,
  user_id: "user",
};

test("the journal continues past an unreadable older document without dropping healthy entries", async () => {
  const entry = (date: string, supported = true) => ({
    ...metadata,
    block_edges: [],
    block_nodes: [
      {
        data: {
          content: "Original saved writing",
          type: supported ? "paragraph" : "futureBlock",
        },
        document_id: metadata.document_id,
        id: "stored-block",
        parent_id: null,
        user_id: metadata.user_id,
      },
    ],
    date,
  });
  const newer = entry("2026-09-29");
  const unreadable = entry("2026-09-28", false);
  const older = entry("2026-09-27");
  const original = structuredClone(unreadable);
  const findMany = vi
    .fn()
    .mockResolvedValueOnce([newer, unreadable])
    .mockResolvedValueOnce([unreadable, older])
    .mockResolvedValueOnce([older]);
  const caller = initTRPC
    .context<TRPCContext>()
    .create()
    .router(journalRouter)
    .createCaller({
      db: {
        query: { JournalEntry: { findFirst: async () => undefined, findMany } },
      },
      session: { user: { id: "user" } },
    } as unknown as TRPCContext);
  const first = await caller.getFeed({ limit: 1 });
  expect(first.older).toBe(newer.date);
  expect(first.entries).toMatchObject([
    { blocks: expect.any(Array), date: newer.date },
  ]);
  const second = await caller.getFeed({
    cursor: { before: newer.date },
    limit: 1,
  });
  expect(second.older).toBe(unreadable.date);
  expect(second.entries).toEqual([
    { ...metadata, contentReadError: true, date: unreadable.date },
  ]);
  expect(JSON.stringify(second)).not.toContain("Original saved writing");
  const third = await caller.getFeed({
    cursor: { before: unreadable.date },
    limit: 1,
  });
  expect(third.older).toBeNull();
  expect(third.entries).toMatchObject([
    { blocks: expect.any(Array), date: older.date },
  ]);
  expect(unreadable).toEqual(original);
});
