vi.mock("~/explore/refresh", () => ({
  lockExploreOwner: vi.fn(),
  markExploreDirty: vi.fn(),
}));

import { Document } from "@acme/db/schema";
import { initTRPC } from "@trpc/server";
import { beforeEach, expect, test, vi } from "vitest";
import type { TRPCContext } from "../trpc";
import { journalRouter } from "./journal";

vi.mock("~/env", () => ({ env: { PUBLIC_WEB_URL: "https://journl.example" } }));

const mocks = vi.hoisted(() => ({ persist: vi.fn() }));
vi.mock("../../workflows/document-embedding", () => ({
  startDocumentEmbedding: vi.fn(),
}));
vi.mock("../shared/block-transaction", async (original) => ({
  ...(await original<typeof import("../shared/block-transaction")>()),
  saveTransactions: mocks.persist,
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
const v2 = "2026-09-29 12:00:00.000002+00";
const metadata = {
  created_at: v1,
  date: "2026-09-29",
  document_id: "b196fb5d-6e49-4fe6-8184-85165f595097",
  id: "3c469dbd-6b5c-4cbd-ac7d-9481849bd0ce",
  updated_at: v1,
  user_id: "user",
};

function setup(current: typeof metadata | undefined = metadata) {
  const read = vi.fn(async () => current);
  const execute = vi.fn(async () => {});
  const insert = vi.fn((table) => ({
    values: () => ({
      returning: async () => [
        table === Document ? { id: metadata.document_id } : metadata,
      ],
    }),
  }));
  const update = vi.fn(() => ({
    set: () => ({
      where: () => ({
        returning: async () => [{ ...metadata, updated_at: v2 }],
      }),
    }),
  }));
  const tx = {
    execute,
    insert,
    query: {
      JournalCollaboration: { findFirst: async () => undefined },
      JournalEntry: { findFirst: read },
    },
    update,
  };
  const db = {
    transaction: async (fn: (transaction: typeof tx) => Promise<unknown>) =>
      fn(tx),
  };
  const caller = initTRPC
    .context<TRPCContext>()
    .create()
    .router(journalRouter)
    .createCaller({
      db,
      session: { user: { id: "user" } },
    } as unknown as TRPCContext);
  return { caller, execute, insert, read, update };
}

beforeEach(() =>
  mocks.persist
    .mockReset()
    .mockResolvedValue({ id: metadata.document_id, updatedAt: v2 }),
);

test("a successful save checks the version under the lock and returns its new version", async () => {
  const { caller, execute, read } = setup();
  const result = await caller.saveTransactions({
    date: metadata.date,
    document_id: metadata.document_id,
    expected_updated_at: v1,
    transactions: [],
  });
  expect(execute.mock.invocationCallOrder[0]).toBeLessThan(
    read.mock.invocationCallOrder[0] ?? 0,
  );
  expect(mocks.persist).toHaveBeenCalledTimes(1);
  expect(result.updated_at).toBe(v2);
});

test("replaying a committed request fails before applying any block or edge operations", async () => {
  const { caller, update } = setup({ ...metadata, updated_at: v2 });
  await expect(
    caller.saveTransactions({
      date: metadata.date,
      document_id: metadata.document_id,
      expected_updated_at: v1,
      transactions: [],
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(mocks.persist).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

test("a lost creation response cannot cause duplicate document creation on retry", async () => {
  const { caller, insert } = setup();
  await expect(
    caller.saveTransactions({
      date: metadata.date,
      document_id: null,
      expected_updated_at: null,
      transactions: [],
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(insert).not.toHaveBeenCalled();
  expect(mocks.persist).not.toHaveBeenCalled();
});

test("a document ID must belong to the requested journal entry", async () => {
  const { caller } = setup();
  await expect(
    caller.saveTransactions({
      date: metadata.date,
      document_id: "05fa77de-c497-44c7-a8e4-6267a92483e0",
      expected_updated_at: v1,
      transactions: [],
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(mocks.persist).not.toHaveBeenCalled();
});

test("Entries pagination continues past an unreadable older document without dropping healthy entries", async () => {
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
      db: { query: { JournalEntry: { findMany } } },
      session: { user: { id: "user" } },
    } as unknown as TRPCContext);
  const first = await caller.getEntries({ limit: 1 });
  expect(first.nextPage).toBe(newer.date);
  expect(first.timeline.find((row) => row.date === newer.date)).toMatchObject({
    blocks: expect.any(Array),
  });
  const second = await caller.getEntries({ cursor: first.nextPage, limit: 1 });
  expect(second.nextPage).toBe(unreadable.date);
  expect(second.timeline).toEqual([
    { ...metadata, contentReadError: true, date: unreadable.date },
  ]);
  expect(second.timeline[0]).not.toHaveProperty("blocks");
  expect(JSON.stringify(second)).not.toContain("Original saved writing");
  const third = await caller.getEntries({ cursor: second.nextPage, limit: 1 });
  expect(third.nextPage).toBeNull();
  expect(third.timeline[0]).toMatchObject({
    blocks: expect.any(Array),
    date: older.date,
  });
  expect(unreadable).toEqual(original);
});

test("Timeline isolates unreadable saved entries instead of treating them as empty days", async () => {
  const findMany = vi.fn().mockResolvedValue([
    {
      ...metadata,
      block_edges: [],
      block_nodes: [
        {
          data: { type: "futureBlock" },
          document_id: metadata.document_id,
          id: "stored-block",
          parent_id: null,
          user_id: metadata.user_id,
        },
      ],
    },
  ]);
  const caller = initTRPC
    .context<TRPCContext>()
    .create()
    .router(journalRouter)
    .createCaller({
      db: { query: { JournalEntry: { findMany } } },
      session: { user: { id: "user" } },
    } as unknown as TRPCContext);
  const result = await caller.getTimeline({
    cursor: new Date(`${metadata.date}T12:00:00`).getTime(),
    limit: 2,
  });
  expect(result.timeline[0]).toMatchObject({
    contentReadError: true,
    date: metadata.date,
  });
  expect(result.timeline[0]).not.toHaveProperty("blocks");
  expect(result.timeline[1]).toEqual({ date: "2026-09-28" });
});
