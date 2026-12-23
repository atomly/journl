import type { SessionWrite } from "@acme/better-editor/collaboration/session";
// Unlike crypto.randomUUID, it works on plain-HTTP LAN addresses.
import { createEditorId } from "@acme/better-editor/engine/id";
import { openIndexedDbEditStore } from "./indexed-db-edit-store";
import type { LocalEditRecord, LocalEditStore } from "./local-edit-store";

/** Keeps the unsent writes of one session. */
export type LocalEditKeeper = {
  /** Writes that closed tabs left for this document, oldest first. */
  restored: SessionWrite[];
  /** Replace what is kept with the session's latest report. */
  keep(writes: readonly SessionWrite[]): void;
  /** The user discarded the writes. Remove them. */
  forget(): void;
  /**
   * The server reserved the document. Its writes no longer need a place to be
   * found again, and are handed over by document like any other.
   */
  reserved(): void;
};

export type LocalEdits = {
  /** Whether unsent writes survive a reload right now. */
  readonly available: boolean;
  /** Whether `ready` has resolved. */
  readonly settled: boolean;
  /**
   * Resolves once `open` can be called, within a second. Never rejects. If
   * storage does not answer in time, edits are kept in memory only.
   */
  readonly ready: Promise<void>;
  /**
   * Start keeping one session's writes. Call after `ready`.
   *
   * @param options.adopt - Hand over what closed tabs left for this document.
   *   Pass false if the session cannot restore writes, so they stay for later.
   * @param options.place - Where a document the server has not reserved yet
   *   is shown, such as an empty journal date. Leave it out for saved ones.
   */
  open(
    documentId: string,
    options?: { adopt?: boolean; place?: string },
  ): LocalEditKeeper | undefined;
  /**
   * The unreserved document that closed tabs typed in at a place, if they left
   * writes. It can only be found again this way.
   */
  leftDocument(place: string): string | undefined;
};

const TAB_LOCK = "journl-local-edits-tab:";
/** How long editors wait for this device's storage before opening without it. */
const READY_TIMEOUT_MS = 1_000;

/**
 * Hold a lock for as long as this tab lives. Browsers release it when the tab
 * closes or crashes, which tells other tabs that its records are left behind.
 */
function holdTabLock(tab: string) {
  void navigator.locks
    ?.request(`${TAB_LOCK}${tab}`, () => new Promise<never>(() => {}))
    .catch(() => {});
}

async function liveTabs() {
  if (!navigator.locks) return undefined;
  const { held = [] } = await navigator.locks.query();
  return new Set(
    held.flatMap(({ name }) =>
      name?.startsWith(TAB_LOCK) ? [name.slice(TAB_LOCK.length)] : [],
    ),
  );
}

/**
 * Unsent writes of one account in this tab, kept on the device.
 *
 * Each session keeps its own record. When the page loads, records of tabs
 * that have closed are handed to the next session that opens their document.
 * That session sends them and keeps them under its own record. Live tabs keep
 * theirs, because they still send them. Without Web Locks every left record
 * is handed over; write IDs still keep the server from saving one twice.
 *
 * Only this account's records are read. Signing out removes them. An expired
 * session keeps them for when the same account signs in again.
 */
export function createLocalEdits({
  user,
  store,
}: {
  user: string;
  store: Promise<LocalEditStore>;
}): LocalEdits {
  const tab = createEditorId();
  holdTabLock(tab);
  let available = false;
  let settled = false;
  let opened: LocalEditStore | undefined;
  /** Left records by document, not handed to a session yet. */
  const left = new Map<string, LocalEditRecord[]>();

  const ready = (async () => {
    try {
      const loading = (async () => {
        const device = await store;
        const [records, live] = await Promise.all([
          device.list(user),
          liveTabs(),
        ]);
        return { device, live, records };
      })();
      // Editors wait for this. Storage that never answers must not hide them.
      const loaded = await Promise.race([
        loading,
        new Promise<undefined>((resolve) =>
          setTimeout(resolve, READY_TIMEOUT_MS),
        ),
      ]);
      if (!loaded) {
        loading.catch(() => {});
        return;
      }
      const { device, live, records } = loaded;
      for (const record of records) {
        if (record.tab === tab || live?.has(record.tab)) continue;
        const list = left.get(record.documentId) ?? [];
        list.push(record);
        left.set(record.documentId, list);
      }
      opened = device;
      available = true;
    } catch {
      // Without storage, edits are only kept in memory, as before.
    } finally {
      settled = true;
    }
  })();

  function open(
    documentId: string,
    { adopt = true, place }: { adopt?: boolean; place?: string } = {},
  ): LocalEditKeeper | undefined {
    const device = opened;
    if (!device || !available) return undefined;
    const owner = createEditorId();
    const records = adopt
      ? [...(left.get(documentId) ?? [])].sort((a, b) => a.savedAt - b.savedAt)
      : [];
    if (adopt) left.delete(documentId);
    /** Removed together with the first record this session saves. */
    let adopted = records.map((record) => record.owner);
    const seen = new Set<string>();
    const restored = records
      .flatMap((record) => record.writes)
      .filter((write) => !seen.has(write.id) && seen.add(write.id));

    let unreserved = place;
    let latest: readonly SessionWrite[] = [];
    const save = (writes: readonly SessionWrite[]) => {
      const replaces = adopted;
      adopted = [];
      latest = writes;
      device
        .put(
          {
            documentId,
            owner,
            ...(unreserved && { place: unreserved }),
            savedAt: Date.now(),
            tab,
            user,
            writes: [...writes],
          },
          replaces,
        )
        .catch(() => {
          // Full or blocked storage. Ask before leaving again.
          available = false;
        });
    };

    return {
      forget: () => save([]),
      keep: save,
      reserved() {
        if (!unreserved) return;
        unreserved = undefined;
        if (latest.length) save(latest);
      },
      restored,
    };
  }

  function leftDocument(place: string) {
    const records = [...left.values()]
      .flat()
      .filter((record) => record.place === place);
    return records.sort((a, b) => b.savedAt - a.savedAt)[0]?.documentId;
  }

  return {
    get available() {
      return available;
    },
    leftDocument,
    open,
    ready,
    get settled() {
      return settled;
    },
  };
}

/** Local edits of the signed-in account, in IndexedDB. */
export function openLocalEdits(user: string) {
  return createLocalEdits({ store: openIndexedDbEditStore(), user });
}

/** Remove every kept write of an account, when it signs out. */
export async function forgetLocalEdits(user: string) {
  const store = await openIndexedDbEditStore();
  await store.clearUser(user);
}
