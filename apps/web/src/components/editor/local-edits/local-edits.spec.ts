import type { SessionWrite } from "@acme/better-editor/collaboration/session";
import { afterEach, expect, test, vi } from "vitest";
import type { LocalEditRecord, LocalEditStore } from "./local-edit-store";
import { createLocalEdits } from "./local-edits";
import { createMemoryEditStore } from "./memory-edit-store";

const write = (id: string): SessionWrite => ({
  base: 1,
  id,
  update: new Uint8Array([id.length]),
});

function left(change: Partial<LocalEditRecord>): LocalEditRecord {
  return {
    documentId: "doc",
    owner: crypto.randomUUID(),
    savedAt: 1,
    tab: "closed-tab",
    user: "ada",
    writes: [write("w1")],
    ...change,
  };
}

/** Tabs whose lock is held, as `navigator.locks.query` reports them. */
function stubLiveTabs(tabs: string[]) {
  vi.stubGlobal("navigator", {
    ...navigator,
    locks: {
      query: async () => ({
        held: tabs.map((tab) => ({ name: `journl-local-edits-tab:${tab}` })),
      }),
      request: () => new Promise(() => {}),
    },
  });
}

async function device(records: LocalEditRecord[]) {
  const store = createMemoryEditStore();
  for (const record of records) await store.put(record);
  return store;
}

afterEach(() => vi.unstubAllGlobals());

test("writes a closed tab left are handed to one session and replaced by its first save", async () => {
  stubLiveTabs([]);
  const store = await device([
    left({ savedAt: 2, writes: [write("w2")] }),
    left({ savedAt: 1, writes: [write("w1")] }),
    left({ documentId: "other", writes: [write("w3")] }),
  ]);
  const local = createLocalEdits({
    store: Promise.resolve(store),
    user: "ada",
  });
  await local.ready;

  const keeper = local.open("doc");
  expect(keeper?.restored.map((each) => each.id)).toEqual(["w1", "w2"]);
  expect(local.open("doc")?.restored).toEqual([]);

  keeper?.keep([write("w2"), write("w4")]);
  await vi.waitFor(async () => {
    const records = await store.list("ada");
    expect(records.map((record) => record.documentId).sort()).toEqual([
      "doc",
      "other",
    ]);
    expect(
      records.find((record) => record.documentId === "doc")?.writes,
    ).toEqual([write("w2"), write("w4")]);
  });
});

test("a live tab keeps its writes", async () => {
  stubLiveTabs(["open-tab"]);
  const store = await device([left({ tab: "open-tab" })]);
  const local = createLocalEdits({
    store: Promise.resolve(store),
    user: "ada",
  });
  await local.ready;
  expect(local.open("doc")?.restored).toEqual([]);
});

test("another account's writes are never handed over", async () => {
  stubLiveTabs([]);
  const store = await device([left({ user: "grace" })]);
  const local = createLocalEdits({
    store: Promise.resolve(store),
    user: "ada",
  });
  await local.ready;
  expect(local.open("doc")?.restored).toEqual([]);
  expect(await store.list("grace")).toHaveLength(1);
});

test("a write left by two tabs is restored once", async () => {
  stubLiveTabs([]);
  // Two tabs adopted the same writes, then both closed.
  const store = await device([
    left({ tab: "first", writes: [write("w1"), write("w2")] }),
    left({ savedAt: 2, tab: "second", writes: [write("w1"), write("w2")] }),
  ]);
  const local = createLocalEdits({
    store: Promise.resolve(store),
    user: "ada",
  });
  await local.ready;
  expect(local.open("doc")?.restored.map((each) => each.id)).toEqual([
    "w1",
    "w2",
  ]);
});

test("discarding removes the session's writes and those it adopted", async () => {
  stubLiveTabs([]);
  const store = await device([left({})]);
  const local = createLocalEdits({
    store: Promise.resolve(store),
    user: "ada",
  });
  await local.ready;
  local.open("doc")?.forget();
  await vi.waitFor(async () => expect(await store.list("ada")).toEqual([]));
});

test("without storage, or when saving fails, nothing claims to be kept", async () => {
  stubLiveTabs([]);
  const missing = createLocalEdits({
    store: Promise.reject(new Error("No IndexedDB")),
    user: "ada",
  });
  await missing.ready;
  expect(missing.available).toBe(false);
  expect(missing.open("doc")).toBeUndefined();

  const full: LocalEditStore = {
    ...createMemoryEditStore(),
    put: () => Promise.reject(new DOMException("Full", "QuotaExceededError")),
  };
  const failing = createLocalEdits({
    store: Promise.resolve(full),
    user: "ada",
  });
  await failing.ready;
  expect(failing.available).toBe(true);
  failing.open("doc")?.keep([write("w1")]);
  await vi.waitFor(() => expect(failing.available).toBe(false));
});

test("works on plain-HTTP addresses, where crypto.randomUUID is missing", async () => {
  stubLiveTabs([]);
  vi.stubGlobal("crypto", {
    getRandomValues: crypto.getRandomValues.bind(crypto),
  });
  const store = createMemoryEditStore();
  const local = createLocalEdits({
    store: Promise.resolve(store),
    user: "ada",
  });
  await local.ready;
  local.open("doc")?.keep([write("w1")]);
  await vi.waitFor(async () => expect(await store.list("ada")).toHaveLength(1));
});

test("an unreserved document is found again by where it was typed, until the server reserves it", async () => {
  stubLiveTabs([]);
  const store = await device([
    left({ documentId: "older", place: "2024-05-01", savedAt: 1 }),
    left({ documentId: "newer", place: "2024-05-01", savedAt: 2 }),
    left({ documentId: "saved" }),
  ]);
  const local = createLocalEdits({
    store: Promise.resolve(store),
    user: "ada",
  });
  await local.ready;
  expect(local.leftDocument("2024-05-01")).toBe("newer");
  expect(local.leftDocument("2024-05-02")).toBeUndefined();

  const keeper = local.open("proposed", { place: "2024-05-02" });
  keeper?.keep([write("w5")]);
  const placeOf = async () =>
    (await store.list("ada")).find((record) => record.documentId === "proposed")
      ?.place;
  await vi.waitFor(async () => expect(await placeOf()).toBe("2024-05-02"));

  // Once reserved, a later load hands the writes over by document only.
  keeper?.reserved();
  await vi.waitFor(async () => expect(await placeOf()).toBeUndefined());
  const next = createLocalEdits({ store: Promise.resolve(store), user: "ada" });
  await next.ready;
  expect(next.leftDocument("2024-05-02")).toBeUndefined();
  expect(next.open("proposed")?.restored).toEqual([write("w5")]);
});

test("storage that never answers lets editors open after a second, without keeping edits", async () => {
  vi.useFakeTimers();
  try {
    stubLiveTabs([]);
    const local = createLocalEdits({
      store: new Promise<LocalEditStore>(() => {}),
      user: "ada",
    });
    let settled = false;
    void local.ready.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
    expect(local.available).toBe(false);
    expect(local.open("doc")).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});
