import { IDBFactory } from "fake-indexeddb";
import { expect, test } from "vitest";
import { describeEditStorage } from "../testing/edit-storage-contract";
import { createDevice } from "../testing/memory-storage";
import { createIndexedDbStorage, indexedDbStorage } from "./indexed-db-storage";
import { openTab } from "./open-tabs";

const indexedDbDevice = (locks?: null) => () => {
  const factory = new IDBFactory();
  return {
    openTab(storageKey = "ada") {
      const tab = locks === null ? openTab(noLocks) : openTab();
      return {
        close: tab.close,
        storage: createIndexedDbStorage({ factory, storageKey, tab }),
      };
    },
  };
};

/** A browser that refuses locks, which behaves like one without them. */
const noLocks: LockManager = {
  query: async () => ({}),
  request: async () => {
    throw new DOMException("Refused", "SecurityError");
  },
};

describeEditStorage("IndexedDB", indexedDbDevice());
describeEditStorage("IndexedDB without Web Locks", indexedDbDevice(null));
describeEditStorage("memory", () => {
  const devices = new Map<string, ReturnType<typeof createDevice>>();
  return {
    openTab(storageKey = "ada") {
      const device = devices.get(storageKey) ?? createDevice();
      devices.set(storageKey, device);
      const storage = device.openTab();
      return { close: () => device.closeTab(storage), storage };
    },
  };
});

test("each tab hears when another one is gone, whichever opened first", async () => {
  const device = indexedDbDevice()();
  const [first, second] = [device.openTab(), device.openTab()];
  const heard = (tab: typeof first) =>
    new Promise<void>((resolve) => {
      tab.storage.onTabClosed(resolve);
    });
  // Nothing is kept. By then both are open.
  await Promise.all([first.storage.take(), second.storage.take()]);
  const third = device.openTab();
  await third.storage.take();
  const [byFirst, byThird] = [heard(first), heard(third)];
  second.close();
  await Promise.all([byFirst, byThird]);
  const byFirstAgain = heard(first);
  third.close();
  await byFirstAgain;
  first.close();
});

test("the edits of a tab that is still open can be taken once it is gone", async () => {
  const device = indexedDbDevice()();
  const [closing, next] = [device.openTab(), device.openTab()];
  const edits = { documentId: "note", edits: [], id: "last-words" };
  await closing.storage.put(edits);
  const closed = new Promise<void>((resolve) => {
    next.storage.onTabClosed(resolve);
  });
  expect(await next.storage.take()).toEqual([]);
  closing.close();
  await closed;
  expect(await next.storage.take()).toEqual([edits]);
});

test("a browser that blocks IndexedDB fails each call, and works once it allows it", async () => {
  const factory = new IDBFactory();
  const allowed = factory.open.bind(factory);
  factory.open = () => {
    throw new DOMException("Blocked", "InvalidStateError");
  };
  const storage = createIndexedDbStorage({
    factory,
    storageKey: "ada",
    tab: openTab(),
  });
  await expect(storage.take()).rejects.toThrow("Blocked");
  await expect(storage.count()).rejects.toThrow("Blocked");
  factory.open = allowed;
  expect(await storage.count()).toBe(0);
});

test("a newer version of the app can upgrade the database", async () => {
  const factory = new IDBFactory();
  const storage = createIndexedDbStorage({
    factory,
    storageKey: "ada",
    tab: openTab(),
  });
  expect(await storage.count()).toBe(0);
  await new Promise<void>((resolve, reject) => {
    const newer = factory.open("better-editor-unsent-edits", 2);
    newer.onsuccess = () => resolve();
    newer.onerror = () => reject(newer.error);
    newer.onblocked = () => reject(new Error("The old version is in the way."));
  });
  await expect(storage.count()).rejects.toThrow();
});

test("a server keeps nothing, and shares nothing", async () => {
  const storage = indexedDbStorage("ada");
  expect(indexedDbStorage("ada")).not.toBe(storage);
  expect(await storage.take()).toEqual([]);
  expect(await storage.count()).toBe(0);
});
