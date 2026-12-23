import { expect, test } from "vitest";
import type { LocalEditRecord, LocalEditStore } from "./local-edit-store";

/** How a contract run reaches an adapter. */
type Adapter = {
  /** A new, empty device. */
  create(): Promise<{
    store: LocalEditStore;
    /** The same device after the page loads again. */
    reopen(): Promise<LocalEditStore>;
  }>;
};

let ids = 0;
function record(change: Partial<LocalEditRecord> = {}): LocalEditRecord {
  const id = `write-${++ids}`;
  return {
    documentId: "document-1",
    owner: "session-1",
    savedAt: 1,
    tab: "tab-1",
    user: "user-1",
    writes: [{ base: 3, id, update: new Uint8Array([1, 2, 3]) }],
    ...change,
  };
}

const sorted = (records: LocalEditRecord[]) =>
  [...records].sort((a, b) =>
    `${a.documentId}/${a.owner}`.localeCompare(`${b.documentId}/${b.owner}`),
  );

/** Tests every adapter of `LocalEditStore` must pass. */
export function describeLocalEditStore(adapter: Adapter) {
  test("keeps writes byte for byte across a reload", async () => {
    const { store, reopen } = await adapter.create();
    const kept = record({
      writes: [
        { base: 3, id: "a", update: new Uint8Array([0, 255, 7]) },
        {
          base: 4,
          id: "b",
          resumes: new Uint8Array([9]),
          update: new Uint8Array([9, 10]),
        },
      ],
    });
    await store.put(kept);
    const [found] = await (await reopen()).list("user-1");
    expect(found).toEqual(kept);
    expect(found?.writes[0]?.update).toBeInstanceOf(Uint8Array);
  });

  test("replaces a session's record and removes it once nothing is unsent", async () => {
    const { store } = await adapter.create();
    await store.put(record());
    const latest = record({ savedAt: 2 });
    await store.put(latest);
    expect(await store.list("user-1")).toEqual([latest]);

    await store.put({ ...latest, writes: [] });
    expect(await store.list("user-1")).toEqual([]);
  });

  test("keeps sessions and documents apart", async () => {
    const { store } = await adapter.create();
    const records = [
      record(),
      record({ owner: "session-2" }),
      record({ documentId: "document-2" }),
    ];
    for (const each of records) await store.put(each);
    expect(sorted(await store.list("user-1"))).toEqual(sorted(records));
  });

  test("adopting records replaces them in one step", async () => {
    const { store } = await adapter.create();
    const left = [record({ owner: "closed-1" }), record({ owner: "closed-2" })];
    const elsewhere = record({ documentId: "document-2", owner: "closed-1" });
    for (const each of [...left, elsewhere]) await store.put(each);

    const adopted = record({
      owner: "session-3",
      writes: left.flatMap((each) => each.writes),
    });
    await store.put(adopted, ["closed-1", "closed-2"]);
    expect(sorted(await store.list("user-1"))).toEqual(
      sorted([adopted, elsewhere]),
    );
  });

  test("never lists or clears another account's writes", async () => {
    const { store } = await adapter.create();
    const mine = record();
    const theirs = record({ user: "user-2" });
    await store.put(mine);
    await store.put(theirs);
    expect(await store.list("user-1")).toEqual([mine]);

    await store.clearUser("user-1");
    expect(await store.list("user-1")).toEqual([]);
    expect(await store.list("user-2")).toEqual([theirs]);
  });

  test("saves in the order the writes are reported", async () => {
    const { store } = await adapter.create();
    const reports = [1, 2, 3, 4].map((savedAt) => record({ savedAt }));
    // A session reports without waiting for the previous save.
    await Promise.all(reports.map((each) => store.put(each)));
    expect(await store.list("user-1")).toEqual([reports.at(-1)]);
  });
}
