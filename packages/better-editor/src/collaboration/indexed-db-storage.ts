import type { EditStorage, UnsentEdits } from "./edit-storage";
import { openTab, type Tab } from "./open-tabs";

const DATABASE = "better-editor-unsent-edits";
const VERSION = 1;
const STORE = "edits";
const BY_ACCOUNT = "account";

type Row = UnsentEdits & {
  account: string;
  savedAt: number;
  /** The tab that sends it. */
  tab: string;
};

function isRow(value: unknown): value is Row {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    "tab" in value &&
    "savedAt" in value &&
    "documentId" in value &&
    "edits" in value &&
    Array.isArray(value.edits)
  );
}

let thisTab: Tab | undefined;
const storages = new Map<string, EditStorage>();

/**
 * Keep the unsent edits of one account in this browser's IndexedDB.
 *
 * It returns the same object for the same account, so a component can call it
 * while it renders. Nothing is opened until edits are read or stored.
 *
 * Another account never sees these edits. Call `clear` when the person signs
 * out. Do not call it when a session expires, so that the edits are still
 * there when the same person signs in again.
 *
 * @param account - Names the account, for example its user ID.
 */
export function indexedDbStorage(account: string): EditStorage {
  // A server renders for many people. It must not remember any of them.
  if (typeof window === "undefined") return { ...nothingKept };
  const existing = storages.get(account);
  if (existing) return existing;
  thisTab ??= openTab();
  const storage = createIndexedDbStorage({ account, tab: thisTab });
  storages.set(account, storage);
  return storage;
}

const nothingKept: EditStorage = {
  clear: async () => {},
  count: async () => 0,
  onClear: () => () => {},
  onTabClosed: () => () => {},
  put: async () => {
    throw new Error("Edits can only be stored in a browser.");
  },
  remove: async () => {},
  take: async () => [],
};

/** The storage of one account in one tab. */
export function createIndexedDbStorage({
  account,
  factory,
  tab,
}: {
  account: string;
  /** Another IndexedDB, for tests. */
  factory?: IDBFactory;
  tab: Tab;
}): EditStorage {
  let opening: Promise<IDBDatabase> | undefined;
  /** Opens again after a failure, or when the browser closed the database. */
  function open() {
    opening ??= openDatabase(factory ?? indexedDB, () => {
      opening = undefined;
    }).catch((error: unknown) => {
      opening = undefined;
      throw error;
    });
    return opening;
  }
  async function transact<T>(
    mode: IDBTransactionMode,
    run: (rows: IDBObjectStore) => T | Promise<T>,
  ) {
    const transaction = (await open()).transaction(STORE, mode);
    const done = finished(transaction);
    const [result] = await Promise.all([
      run(transaction.objectStore(STORE)),
      done,
    ]);
    return result;
  }
  const allOf = async (rows: IDBObjectStore) =>
    (await request(rows.index(BY_ACCOUNT).getAll(account))).filter(isRow);

  const listeners = new Set<() => void>();
  const tellListeners = () => {
    for (const listener of [...listeners]) listener();
  };
  tab.onCleared((cleared) => {
    if (cleared === account) tellListeners();
  });

  return {
    async clear() {
      // Open documents forget their edits, even if the device never answers.
      tellListeners();
      await transact("readwrite", async (rows) => {
        const keys = await request(rows.index(BY_ACCOUNT).getAllKeys(account));
        for (const key of keys) rows.delete(key);
      });
      tab.announceCleared(account);
    },
    async count() {
      const rows = await transact("readonly", allOf);
      return new Set(rows.map(({ documentId }) => documentId)).size;
    },
    onClear(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    onTabClosed: tab.onClosed,
    async put({ documentId, edits, id }) {
      const row: Row = {
        account,
        documentId,
        edits,
        id,
        savedAt: Date.now(),
        tab: tab.id,
      };
      await transact("readwrite", (rows) => void rows.put(row));
    },
    async remove(id) {
      await transact("readwrite", (rows) => void rows.delete([account, id]));
    },
    async take() {
      // Others must see this tab before it takes anything over.
      await tab.opened;
      const found = await transact("readonly", allOf);
      const isLeft = (row: Row) => row.tab !== tab.id;
      if (!found.some(isLeft)) return [];
      // Look for open tabs after reading. A tab that took a row over before
      // that was already open.
      const open = await tab.others();
      const left = new Map(
        found
          .filter((row) => isLeft(row) && !open.has(row.tab))
          .map((row) => [row.id, row.tab]),
      );
      const taken = await transact("readwrite", async (rows) => {
        const current = await allOf(rows);
        // Leave the ones that another tab took meanwhile.
        const mine = current.filter((row) => left.get(row.id) === row.tab);
        for (const row of mine) rows.put({ ...row, tab: tab.id });
        return mine;
      });
      return taken
        .sort((a, b) => a.savedAt - b.savedAt)
        .map(({ documentId, edits, id }) => ({ documentId, edits, id }));
    },
  };
}

async function openDatabase(factory: IDBFactory, onClosed: () => void) {
  const opening = factory.open(DATABASE, VERSION);
  opening.onupgradeneeded = () => {
    opening.result
      .createObjectStore(STORE, { keyPath: ["account", "id"] })
      .createIndex(BY_ACCOUNT, "account");
  };
  const database = await request(opening);
  database.onclose = onClosed;
  // A newer version of the app wants to change the database. Let it.
  database.onversionchange = () => {
    database.close();
    onClosed();
  };
  return database;
}

function request<T>(pending: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    pending.onsuccess = () => resolve(pending.result);
    pending.onerror = () => reject(pending.error);
  });
}

function finished(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("The transaction was aborted."));
  });
}
