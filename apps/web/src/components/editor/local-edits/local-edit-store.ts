import type { SessionWrite } from "@acme/better-editor/collaboration/session";

/**
 * The unsent writes of one editing session, kept on this device.
 *
 * One record belongs to one session, so two sessions never overwrite each
 * other, even in the same tab.
 */
export type LocalEditRecord = {
  /** The signed-in account that typed the writes. */
  user: string;
  documentId: string;
  /** The session that keeps this record up to date. */
  owner: string;
  /** The tab that runs the session. A closed tab leaves its records behind. */
  tab: string;
  /**
   * Where the writes were typed, such as a journal date. A new document is
   * found again through it before the server has reserved it.
   */
  place?: string;
  /** Oldest first, as the session reported them. */
  writes: SessionWrite[];
  savedAt: number;
};

/**
 * Where unsent writes are kept on this device.
 *
 * This is the only part that knows the storage technology. Each adapter must
 * pass `describeLocalEditStore` in `local-edit-store.contract.ts`.
 */
export type LocalEditStore = {
  /** Every record of one account. */
  list(user: string): Promise<LocalEditRecord[]>;
  /**
   * Replace the record of `record.owner`. A record without writes is removed.
   *
   * @param replaces - Owners whose records for the same account and document
   *   are removed in the same step, such as records adopted from a closed tab.
   */
  put(record: LocalEditRecord, replaces?: readonly string[]): Promise<void>;
  /** Remove every record of one account. */
  clearUser(user: string): Promise<void>;
};
