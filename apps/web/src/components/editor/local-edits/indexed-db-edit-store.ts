import type { LocalEditRecord, LocalEditStore } from "./local-edit-store";

const DATABASE = "journl-local-edits";
const VERSION = 1;
const RECORDS = "records";
const BY_USER = "user";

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

function isRecord(value: unknown): value is LocalEditRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    "user" in value &&
    "documentId" in value &&
    "owner" in value &&
    "writes" in value &&
    Array.isArray(value.writes)
  );
}

/**
 * Keeps records in IndexedDB, keyed by account, document and session.
 *
 * Writes are stored as they are, with their Yjs updates as bytes. Nothing is
 * encoded or copied on the main thread beyond what IndexedDB itself clones.
 *
 * @throws If IndexedDB is missing or refuses to open, as in some private modes.
 */
export async function openIndexedDbEditStore(
  factory: IDBFactory = indexedDB,
): Promise<LocalEditStore> {
  const opening = factory.open(DATABASE, VERSION);
  opening.onupgradeneeded = () => {
    const records = opening.result.createObjectStore(RECORDS, {
      keyPath: ["user", "documentId", "owner"],
    });
    records.createIndex(BY_USER, "user");
  };
  const database = await request(opening);
  // Another tab may upgrade the database. Let it, and stop writing here.
  database.onversionchange = () => database.close();

  return {
    async clearUser(user) {
      const transaction = database.transaction(RECORDS, "readwrite");
      const records = transaction.objectStore(RECORDS);
      const keys = await request(records.index(BY_USER).getAllKeys(user));
      for (const key of keys) records.delete(key);
      await finished(transaction);
    },
    async list(user) {
      const transaction = database.transaction(RECORDS, "readonly");
      const found = await request(
        transaction.objectStore(RECORDS).index(BY_USER).getAll(user),
      );
      return found.filter(isRecord);
    },
    async put(record, replaces = []) {
      const transaction = database.transaction(RECORDS, "readwrite");
      const records = transaction.objectStore(RECORDS);
      for (const owner of replaces)
        records.delete([record.user, record.documentId, owner]);
      if (record.writes.length) records.put(record);
      else records.delete([record.user, record.documentId, record.owner]);
      await finished(transaction);
    },
  };
}
