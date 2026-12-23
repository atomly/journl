import { IDBFactory } from "fake-indexeddb";
import { expect, test } from "vitest";
import { openIndexedDbEditStore } from "./indexed-db-edit-store";
import { describeLocalEditStore } from "./local-edit-store.contract";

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

test("a browser without IndexedDB reports that nothing can be kept", async () => {
  const refusing = new IDBFactory();
  refusing.open = () => {
    throw new DOMException("Blocked in private browsing", "InvalidStateError");
  };
  await expect(openIndexedDbEditStore(refusing)).rejects.toThrow(
    "Blocked in private browsing",
  );
});
