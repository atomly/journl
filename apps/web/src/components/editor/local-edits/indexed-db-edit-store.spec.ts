import { IDBFactory } from "fake-indexeddb";
import { expect, test } from "vitest";
import { openIndexedDbEditStore } from "./indexed-db-edit-store";
import { describeLocalEditStore } from "./local-edit-store.contract";
import { createLocalEdits } from "./local-edits";

describeLocalEditStore({
  async create() {
    // Each run gets its own device. Browser tests cover real IndexedDB.
    const device = new IDBFactory();
    return {
      reopen: () => openIndexedDbEditStore(device),
      store: await openIndexedDbEditStore(device),
    };
  },
});

/** Ways a browser's IndexedDB refuses to open, as private modes do. */
const refusals: [string, (device: IDBFactory) => Promise<void>][] = [
  [
    "throws when opened",
    async (device) => {
      device.open = () => {
        throw new DOMException("Blocked", "InvalidStateError");
      };
    },
  ],
  [
    "fails the open request",
    async (device) => {
      // A newer version already exists, so opening this one fails.
      const newer = device.open("journl-local-edits", 2);
      await new Promise((resolve) => {
        newer.onsuccess = resolve;
      });
      newer.result.close();
    },
  ],
];

test.each(refusals)(
  "a device whose IndexedDB %s keeps nothing, and editors still open",
  async (_, refuse) => {
    const device = new IDBFactory();
    await refuse(device);
    const local = createLocalEdits({
      store: openIndexedDbEditStore(device),
      user: "ada",
    });
    await local.ready;
    expect(local.available).toBe(false);
    expect(local.open("doc")).toBeUndefined();
  },
);
