import type { LocalEditRecord, LocalEditStore } from "./local-edit-store";

const key = (user: string, documentId: string, owner: string) =>
  JSON.stringify([user, documentId, owner]);

/**
 * Keeps records in memory, for tests and for code that runs without a browser.
 *
 * @param records - Share one map between instances to act like one device.
 */
export function createMemoryEditStore(
  records = new Map<string, LocalEditRecord>(),
): LocalEditStore {
  return {
    async clearUser(user) {
      for (const [id, record] of records)
        if (record.user === user) records.delete(id);
    },
    async list(user) {
      return [...records.values()]
        .filter((record) => record.user === user)
        .map((record) => structuredClone(record));
    },
    async put(record, replaces = []) {
      for (const owner of replaces)
        records.delete(key(record.user, record.documentId, owner));
      const id = key(record.user, record.documentId, record.owner);
      if (record.writes.length) records.set(id, structuredClone(record));
      else records.delete(id);
    },
  };
}
