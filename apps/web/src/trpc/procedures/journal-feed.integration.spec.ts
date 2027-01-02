import { randomUUID } from "node:crypto";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { initTRPC } from "@trpc/server";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createDocument } from "~/model/document";
import { createPostgresFixture } from "~/testing/postgres";
import type { TRPCContext } from "../trpc";
import { journalFeedProcedures } from "./journal-feed";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("~/env", () => ({ env: { PUBLIC_WEB_URL: "https://journl.example" } }));
vi.mock("../trpc", async () => {
  const { initTRPC } = await import("@trpc/server");
  const t = initTRPC.context<TRPCContext>().create();
  return { workspaceProcedure: t.procedure };
});

const { db, client } = createPostgresFixture(schema);
/** Each writer has one workspace. */
const workspaces = { neighbor: randomUUID(), writer: randomUUID() };
type Writer = keyof typeof workspaces;

const callerFor = (id: Writer) =>
  initTRPC
    .context<TRPCContext>()
    .create()
    .router(journalFeedProcedures)
    .createCaller({
      db,
      session: { user: { id } },
      workspaceId: workspaces[id],
    } as TRPCContext);
const journal = callerFor("writer");

async function write(owner: Writer, dates: string[]) {
  const owned = { user_id: owner, workspace_id: workspaces[owner] };
  for (const date of dates) {
    const { id } = await db.transaction((tx) =>
      createDocument(tx, { userId: owner, workspaceId: workspaces[owner] }),
    );
    await db.insert(schema.JournalEntry).values({
      date,
      document_id: id,
      ...owned,
    });
  }
}

const days = (page: { entries: { date: string }[] }) =>
  page.entries.map((entry) => entry.date);

beforeAll(async () => {
  await client.unsafe('TRUNCATE "user" CASCADE');
  for (const id of ["writer", "neighbor"] as const) {
    await db
      .insert(schema.user)
      .values({ email: `${id}@example.invalid`, id, name: id });
    await createWorkspace(db, {
      icon: "House",
      id: workspaces[id],
      name: "Personal",
      owner_id: id,
    });
  }
  await write("writer", [
    "2026-10-04",
    "2026-10-17",
    "2026-11-03",
    "2026-11-21",
    "2026-11-28",
    "2026-12-06",
    "2026-12-23",
    "2027-01-08",
  ]);
  await write("neighbor", ["2026-11-10", "2026-12-24"]);
});
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-24T12:00:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

test("the journal opens on the latest writing and says that later days exist", async () => {
  const page = await journal.getFeed({ limit: 2 });
  expect(days(page)).toEqual(["2026-12-23", "2026-12-06"]);
  expect(page).toMatchObject({ newer: "2026-12-25", older: "2026-12-06" });
});

test("each day that can be today for the reader comes with a document", async () => {
  const page = await journal.getFeed({ limit: 2 });
  // Midday in UTC on the 24th. Nobody is behind that date, and a tab can stay
  // open for a while. The days with writing are left out.
  expect(page.empty.map((entry) => entry.date).sort()).toEqual([
    "2026-12-24",
    "2026-12-25",
    "2026-12-26",
    "2026-12-27",
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
  ]);
  expect(page.empty.every((entry) => entry.document)).toBe(true);
  // The later pages belong to other days.
  const next = await journal.getFeed({ cursor: { before: "2026-12-06" } });
  expect(next.empty).toEqual([]);
});

test("each day with writing comes with its document, so nobody waits for it", async () => {
  const { entries } = await journal.getFeed({ limit: 2 });
  expect(entries.map((entry) => entry.document)).toEqual(
    entries.map((entry) => ({
      documentId: entry.document_id,
      revision: expect.any(Number),
      state: expect.stringMatching(/./),
    })),
  );
});

test("a date opens with entries on both sides, and more load either way", async () => {
  const page = await journal.getFeed({ around: "2026-11-03", limit: 1 });
  expect(days(page)).toEqual([
    "2026-12-06",
    "2026-11-28",
    "2026-11-21",
    "2026-11-03",
  ]);
  expect(page).toMatchObject({ newer: "2026-12-06", older: "2026-11-03" });

  const newer = await journal.getFeed({
    cursor: { after: "2026-12-06" },
    limit: 1,
  });
  expect(days(newer)).toEqual(["2026-12-23"]);
  expect(newer).toMatchObject({ newer: "2026-12-23", older: "2026-12-23" });

  const older = await journal.getFeed({
    cursor: { before: "2026-11-03" },
    limit: 5,
  });
  expect(days(older)).toEqual(["2026-10-17", "2026-10-04"]);
  expect(older.older).toBeNull();
});

test("the newest page says that nothing is newer", async () => {
  const page = await journal.getFeed({
    cursor: { after: "2026-12-06" },
    limit: 5,
  });
  expect(days(page)).toEqual(["2027-01-08", "2026-12-23"]);
  expect(page.newer).toBeNull();
});

test("an empty date opens between its neighbors", async () => {
  const page = await journal.getFeed({ around: "2026-12-17", limit: 1 });
  expect(days(page)).toEqual(["2027-01-08", "2026-12-23", "2026-12-06"]);
  expect(page).toMatchObject({ newer: null, older: "2026-12-06" });
  expect(page.empty).toContainEqual({
    date: "2026-12-17",
    document: expect.objectContaining({ revision: 0 }),
  });
});

test("a page that became empty still leads back to the entries before it", async () => {
  const page = await journal.getFeed({ cursor: { after: "2027-01-08" } });
  expect(page).toEqual({
    empty: [],
    entries: [],
    newer: null,
    older: "2027-01-09",
  });
  const next = await journal.getFeed({
    cursor: { before: "2027-01-09" },
    limit: 1,
  });
  expect(days(next)).toEqual(["2027-01-08"]);
});

test("dates with writing come from one workspace, oldest first", async () => {
  expect(
    await journal.getDates({ from: "2026-11-01", to: "2026-11-30" }),
  ).toEqual(["2026-11-03", "2026-11-21", "2026-11-28"]);
  expect(await journal.getDates({ from: "2026-12-07", limit: 1 })).toEqual([
    "2026-12-23",
  ]);
  expect(await callerFor("neighbor").getDates({ from: "2026-01-01" })).toEqual([
    "2026-11-10",
    "2026-12-24",
  ]);
});
