import {
  type CollaborativeDocument,
  createLiveReplica,
  createReplica,
  diffCollaborationSnapshots,
  mergeCollaborationUpdates,
} from "../engine/collaboration";
import { createEditorId } from "../engine/id";
import type { DocumentDefinition } from "../spec/types";
import { mergeWrite } from "./merge-write";

/**
 * - `connecting`: loading. There is nothing to show yet.
 * - `local`: the document can be edited, but the server has not confirmed what
 *   is saved yet. This happens while a copy is shown before the first read,
 *   and while catching up after a gap, a reconnect or a tab wake-up. Edits are
 *   kept and sent once the session has caught up.
 * - `ready`: caught up.
 * - `offline`: the server cannot be reached. Retries continue, and a document
 *   that is already shown can still be edited.
 * - `conflict`: the server refused a write or a read. Retries have stopped.
 * - `reload`: this tab runs an outdated editor. Retries have stopped.
 */
export type SessionStatus =
  | "connecting"
  | "local"
  | "ready"
  | "offline"
  | "conflict"
  | "reload";

/** Saved state announced by the stream or returned by a read. */
export type SessionUpdate = {
  revision: number;
  /** Yjs update that leads to `revision`. Absent if there is nothing to apply. */
  update?: Uint8Array;
  /**
   * Latest revision that pending local edits must not skip over. The server has
   * to check older edits against it before they can be merged.
   */
  guardedRevision?: number;
};

export type SessionEvents = {
  revision(event: SessionUpdate): void;
  connection(connected: boolean): void;
};

/** One batch of local edits. A retry reuses the ID, so it can only apply once. */
export type SessionWrite = {
  id: string;
  /** Saved revision the edits were typed on. */
  base: number;
  update: Uint8Array;
  /**
   * Edits that were saved together with someone else's, before this tab could
   * read the result. Typing that follows builds on them, so they are sent again.
   */
  resumes?: Uint8Array;
};

/** A saved revision of the document, without unsaved edits. */
export type SessionSnapshot = {
  revision: number;
  /** Yjs state of the document at `revision`. */
  snapshot: Uint8Array;
};

/** Where a session starts: a saved copy and the writes it could not send. */
export type SessionStart = SessionSnapshot & {
  /**
   * Writes reported by `onPending` in an earlier session, in the same order.
   * They show at once and are sent unchanged after the first read. Each keeps
   * its ID, so one that already reached the server is not saved twice.
   */
  pending?: readonly SessionWrite[];
};

type TimeoutId = ReturnType<typeof setTimeout>;

const INITIAL_SYNC_RETRY_MS = 1250;
const MAX_SYNC_RETRY_MS = 15_000;
/** A focused tab that has not heard from the server for this long checks again. */
const STALE_AFTER_MS = 2500;
/** How long local edits collect before a write, when working alone. */
const SOLO_BATCH_MS = 100;
/** The same, while someone else is editing. Shorter, so they see edits sooner. */
const SHARED_BATCH_MS = 25;
/** How long another writer counts as active after their last edit. */
const PEER_ACTIVITY_MS = 10_000;
/** Browsers cancel requests while leaving a page. Ignore failures this soon after. */
const NAVIGATION_GRACE_MS = 2000;

type SessionOptions<Doc> = {
  initial?: SessionStart;
  commit(
    write: SessionWrite,
  ): Promise<{ revision: number; appliedAsSent?: boolean }>;
  catchUp(request: {
    revision: number;
    vector?: Uint8Array;
  }): Promise<SessionUpdate>;
  subscribe(events: SessionEvents): () => void;
  classifyError?(error: unknown): "retry" | "blocked" | "reload";
  onRevision?(next: number, previous: number): void;
  onStatus?(status: SessionStatus): void;
  onBusy?(busy: boolean): void;
  onDocument?(doc: Doc): void;
  onError?(error: unknown): void;
  onPending?(writes: readonly SessionWrite[]): void;
};
type Session<Doc> = {
  document: Doc;
  close(): void;
  flush(): Promise<number | undefined>;
  readonly revision: number;
};

/**
 * Keep one browser editor in sync with a saved document.
 *
 * The editor changes a local Yjs document immediately. The session collects
 * those edits into batches, sends one batch at a time, and merges what other
 * writers saved. It works as a loop, called `sync`:
 *
 * 1. Send the waiting batch, if any, and wait for its receipt.
 * 2. If the receipt shows that something is missing, read it from the server.
 * 3. If more edits or revisions arrived meanwhile, go again.
 *
 * Edits from others normally arrive through `subscribe` with their content, so
 * step 2 is only needed after a gap, a reconnect, or a tab wake-up. Typing
 * continues meanwhile, with the status `local`.
 *
 * Nothing is sent before the first read, so the server can say what is saved
 * first. A document shown from `initial` can be edited before that.
 *
 * The caller supplies the transport for one document. Unsaved edits live only
 * in this session unless the caller keeps what `onPending` reports.
 *
 * @param options.initial - Saved state to show until the first read confirms
 *   it, such as a copy kept from an earlier session, and writes to restore.
 * @param options.commit - Save a batch. Set `appliedAsSent` on the result only
 *   if the saved document is exactly `base` plus this update.
 * @param options.catchUp - Read what is missing after `revision`.
 * @param options.subscribe - Listen for changes saved by any writer.
 * @param options.classifyError - Decide whether a failure is worth retrying.
 * @param options.onRevision - The local document reached a newer saved revision.
 * @param options.onBusy - Whether unsaved edits exist.
 * @param options.onDocument - The document is loaded and can be shown.
 * @param options.onError - Retries stopped because of this error.
 * @param options.onPending - The writes not confirmed by the server, oldest
 *   first. Called shortly after typing, when a receipt removes a write, when
 *   the page is hidden or left, and when the session closes. A receipt that
 *   arrives after closing is still reported. Pass them back as
 *   `initial.pending` to restore them. Keeping them makes the session stop
 *   asking before the page unloads.
 */
export function openCollaborationSession<const D extends DocumentDefinition>(
  options: SessionOptions<CollaborativeDocument<D>> & { definition: D },
): Session<CollaborativeDocument<D>>;
export function openCollaborationSession(
  options: SessionOptions<unknown> & { definition: DocumentDefinition },
): unknown {
  const { initial, definition } = options;
  const doc = initial
    ? createLiveReplica({ definition, update: initial.snapshot })
    : createLiveReplica({ blocks: [], definition });
  /** Restored writes, sent unchanged before anything typed here. */
  const queued = [...(initial?.pending ?? [])];
  try {
    for (const write of queued) doc.applyUpdate(write.update);
  } catch (error) {
    doc.destroy();
    throw error;
  }
  // Saved copies are never shown, so they skip the check that protects a
  // mounted editor. Opening one still reads it, and merges read it again.
  const reopen = (update: Uint8Array) => createReplica({ definition, update });
  // Local edits move through two places: `buffered`, then `inflight`.
  /** Edits typed since the last batch was sent. */
  let buffered: Uint8Array[] = [];
  /**
   * ID of the buffered batch. It is chosen when the batch starts, so a batch
   * reported by `onPending` is sent with the same ID.
   */
  let batchId = createEditorId();
  /** Saved revision that the oldest buffered edit was typed on. */
  let base = initial?.revision ?? -1;
  /** Batch sent to the server and not confirmed yet. */
  let inflight: SessionWrite | undefined;
  /** Saved edits that `buffered` repeats. */
  let resumes: Uint8Array | undefined;
  /**
   * A saved batch whose surrounding revisions are still missing here. Typing
   * that follows must be sent with it, because it builds on that text.
   */
  let unmerged: Uint8Array | undefined;

  // Saved revisions, from what is known to what is applied.
  /** Latest revision merged into the local document. */
  let revision = initial?.revision ?? -1;
  /**
   * The saved state at `revision`, without local edits, if it is known exactly.
   * Lets this tab merge a newer saved state while the user keeps typing.
   */
  let saved = initial ? reopen(initial.snapshot) : undefined;
  /** Latest revision that new typing can be based on. Includes our own receipts. */
  let localRevision = revision;
  /** Highest revision announced by the stream but not applied. */
  let announcedRevision = revision;
  /** Revision created by our last accepted batch. */
  let lastReceipt = -1;

  // The sync loop.
  /** The running loop, if any. Only one runs at a time. */
  let flight: Promise<void> | undefined;
  let syncTimeoutId: TimeoutId | undefined;
  /** The saved state is unconfirmed until a read succeeds. */
  let waitingForSync = true;
  /** A read has answered. Writes wait for it. */
  let confirmed = false;
  /** Increases whenever a running read can no longer unlock the editor. */
  let syncGeneration = 0;
  let lastChecked = 0;
  let retryDelay = INITIAL_SYNC_RETRY_MS;
  /** The server refused us. Nothing is sent or read again. */
  let blocked = false;
  let disposed = false;

  // The tab and its connection.
  let pageLeaving = false;
  let navigationStarted = 0;
  let visibleSinceSync = !document.hidden;
  let wasConnected = false;
  let unsubscribeEvents: (() => void) | undefined;

  // Batch timing.
  let peerActiveUntil = 0;
  let batchStarted = 0;

  // Reports of unsent writes.
  let pendingChanged = queued.length > 0;
  let reportTimeoutId: TimeoutId | undefined;

  const hasUnsavedEdits = () =>
    Boolean(inflight || queued.length || buffered.length);
  /** Status while catching up: editable once something is shown. */
  const catchingUp = (): SessionStatus =>
    revision >= 0 ? "local" : "connecting";

  /** Writes not confirmed by the server, oldest first. */
  function pendingWrites() {
    const writes = inflight ? [inflight, ...queued] : [...queued];
    if (buffered.length) {
      // Merge as it goes, so each report merges only what is new.
      if (buffered.length > 1) buffered = [mergeCollaborationUpdates(buffered)];
      const [update = new Uint8Array()] = buffered;
      writes.push({ base, id: batchId, update, ...(resumes && { resumes }) });
    }
    return writes;
  }

  /** Report unsent writes now, if they changed since the last report. */
  function reportPending() {
    clearTimeout(reportTimeoutId);
    reportTimeoutId = undefined;
    if (!pendingChanged || !options.onPending) return;
    pendingChanged = false;
    options.onPending(pendingWrites());
  }

  /** Note that unsent writes changed. Typing is reported once per batch. */
  function notePending(now: boolean) {
    pendingChanged = true;
    if (now) reportPending();
    else reportTimeoutId ??= setTimeout(reportPending, SOLO_BATCH_MS);
  }

  /** Send the current batch once its collection window ends. */
  function scheduleWrite() {
    clearTimeout(syncTimeoutId);
    const now = Date.now();
    const delay = now < peerActiveUntil ? SHARED_BATCH_MS : SOLO_BATCH_MS;
    syncTimeoutId = setTimeout(sync, Math.max(0, batchStarted + delay - now));
  }

  /** Switch to short batches, because someone else is editing. */
  function notePeerActivity() {
    peerActiveUntil = Date.now() + PEER_ACTIVITY_MS;
    if (!flight && buffered.length) scheduleWrite();
  }

  /** Record that the local document now includes a saved revision. */
  function acceptRevision(next: number) {
    // Initial loads and reconnects can span old edits. During a write the
    // receipt below distinguishes a peer's edit from our own early SSE echo.
    if (!waitingForSync && !inflight && next > revision && next !== lastReceipt)
      notePeerActivity();
    if (next !== revision) options.onRevision?.(next, revision);
    revision = next;
    if (next >= lastReceipt) unmerged = undefined;
    localRevision = Math.max(localRevision, next);
  }

  /** Apply a saved change to `saved`. Forgets `saved` if it cannot follow. */
  function trackSaved(update: Uint8Array) {
    try {
      saved?.applyUpdate(update);
    } catch {
      saved?.destroy();
      saved = undefined;
    }
  }

  /**
   * Merge a newer saved state while local edits wait to be sent, the way the
   * server would merge them.
   *
   * The server keeps the state that late edits started from for a limited
   * number of revisions. Someone who keeps typing after another writer moved or
   * removed blocks never has a moment without unsent edits, so this tab could
   * not read the merge and its edits would grow older until the server can no
   * longer merge them. Merging here moves the edits onto the newest saved state.
   *
   * It runs without waiting for anything else, so no keystroke lands halfway.
   *
   * @returns Whether the editor now shows `result.revision`.
   */
  async function mergeSavedWhileTyping(result: {
    revision: number;
    update: Uint8Array;
  }) {
    if (
      !saved ||
      base !== revision ||
      inflight ||
      queued.length ||
      !buffered.length
    )
      return false;
    const ancestor = saved.snapshot();
    const next = reopen(ancestor);
    try {
      next.applyUpdate(result.update);
      const merged = await mergeWrite({
        ancestor: () => ancestor,
        definition,
        resumes,
        stale: true,
        state: next.snapshot(),
        structureChanged: true,
        update: mergeCollaborationUpdates(buffered),
      });
      // One update, so the editor keeps the cursor in a rebuilt block. The
      // merged state already contains the newer saved state.
      doc.applyUpdate(diffCollaborationSnapshots(doc.snapshot(), merged.state));
    } catch {
      next.destroy();
      return false;
    }
    saved.destroy();
    saved = next;
    buffered = [doc.updateSince(saved.stateVector())];
    resumes = undefined;
    unmerged = undefined;
    base = result.revision;
    acceptRevision(result.revision);
    notePending(true);
    return true;
  }

  /** Whether saved changes can be applied without disturbing unsaved edits. */
  function canMerge(guardedRevision: number | undefined) {
    // Keep local edits intact until the server checks them against a rewrite.
    return (
      !hasUnsavedEdits() ||
      (guardedRevision !== undefined && guardedRevision <= revision)
    );
  }

  /**
   * Run the loop now, unless it is already running.
   *
   * @param lock - Stop editing until a new read confirms the saved state. Used
   *   when this tab may have missed something.
   */
  function sync(lock = false) {
    if (disposed || pageLeaving || blocked || document.hidden) return;
    if (lock) {
      if (!waitingForSync) syncGeneration++;
      waitingForSync = true;
      options.onStatus?.(catchingUp());
    }
    if (flight) return;
    clearTimeout(syncTimeoutId);
    const checkGeneration = syncGeneration;
    let reading = false;
    /** A read could not be applied over unsent edits. Send them, then retry. */
    let deferred = false;
    flight = (async () => {
      if (confirmed && !inflight) inflight = queued.shift();
      if (confirmed && !inflight && buffered.length) {
        inflight = {
          base,
          id: batchId,
          resumes,
          update: mergeCollaborationUpdates(buffered),
        };
        buffered = [];
        resumes = undefined;
        batchId = createEditorId();
      }
      let caughtUp = false;
      if (inflight) {
        const sent = inflight;
        const before = revision;
        const accepted = await options.commit(sent);
        lastReceipt = accepted.revision;
        if (
          !waitingForSync &&
          (lastReceipt > before + 1 || revision > lastReceipt)
        )
          notePeerActivity();
        if (accepted.revision === sent.base + 1) {
          // SSE may already have advanced localRevision. Queued edits still
          // depend on this write even when its receipt arrives second.
          localRevision = Math.max(localRevision, accepted.revision);
          if (base === sent.base) base = accepted.revision;
          // Advance only across a contiguous, unchanged write or a delta
          // already merged from the stream. A receipt alone is insufficient.
          if (!disposed && accepted.appliedAsSent && revision === sent.base) {
            trackSaved(sent.update);
            acceptRevision(accepted.revision);
          }
          caughtUp = revision >= accepted.revision;
        } else if (revision < accepted.revision) {
          // An intervening rewrite may still be unseen. Keep the old base and
          // include this write when replaying dependent typing against it.
          if (buffered.length) {
            buffered.unshift(sent.update);
            resumes = sent.update;
          } else unmerged = sent.update;
        }
        inflight = undefined;
        notePending(true);
      }
      if (disposed) return;
      if (
        caughtUp &&
        wasConnected &&
        !waitingForSync &&
        checkGeneration === syncGeneration &&
        announcedRevision <= revision
      ) {
        lastChecked = Date.now();
        return;
      }
      // A read consumes the notification even if the server returns an older revision.
      announcedRevision = -1;
      reading = true;
      // Read from `saved`, so the answer also brings `saved` up to date.
      const vector = saved?.stateVector();
      const result = await options.catchUp({
        revision,
        ...(revision >= 0 && vector ? { vector } : {}),
      });
      reading = false;
      confirmed = true;
      if (disposed || pageLeaving) return;
      if (!canMerge(result.guardedRevision)) {
        if (
          !result.update ||
          result.revision <= revision ||
          !(await mergeSavedWhileTyping({ ...result, update: result.update }))
        ) {
          deferred = hasUnsavedEdits();
          return;
        }
        if (disposed || pageLeaving) return;
      } else if (result.revision >= revision) {
        // A streamed revision can arrive while this read is in flight.
        if (result.update) {
          if (vector) {
            doc.applyUpdate(result.update);
            trackSaved(result.update);
          } else {
            // Without a vector the answer is the whole saved state.
            const replacement = reopen(result.update);
            try {
              doc.applyUpdate(result.update);
            } catch (error) {
              replacement.destroy();
              throw error;
            }
            saved?.destroy();
            saved = replacement;
          }
        }
        acceptRevision(result.revision);
      }
      if (checkGeneration !== syncGeneration || document.hidden) return;
      lastChecked = Date.now();
      retryDelay = INITIAL_SYNC_RETRY_MS;
      waitingForSync = false;
      visibleSinceSync = !document.hidden;
      options.onDocument?.(doc);
      options.onStatus?.("ready");
    })()
      .catch((error: unknown) => {
        if (disposed || pageLeaving) return;
        const failure = options.classifyError?.(error) ?? "retry";
        blocked = failure !== "retry";
        waitingForSync = true;
        // WebKit may cancel several reads before a reload dispatches pagehide.
        const retryRead =
          reading &&
          !blocked &&
          navigator.onLine &&
          (retryDelay === INITIAL_SYNC_RETRY_MS ||
            Date.now() - navigationStarted < NAVIGATION_GRACE_MS);
        if (!blocked)
          retryDelay = retryRead
            ? 1_000
            : Math.min(
                Math.max(retryDelay, INITIAL_SYNC_RETRY_MS) * 2,
                MAX_SYNC_RETRY_MS,
              );
        options.onStatus?.(
          failure === "reload"
            ? "reload"
            : blocked
              ? "conflict"
              : retryRead
                ? catchingUp()
                : "offline",
        );
        if (blocked) {
          unsubscribeEvents?.();
          options.onError?.(error);
        }
        if (revision >= 0) options.onDocument?.(doc);
      })
      .finally(() => {
        flight = undefined;
        if (disposed) {
          doc.destroy();
          saved?.destroy();
          return;
        }
        options.onBusy?.(hasUnsavedEdits());
        if (blocked || pageLeaving) return;
        if (
          deferred ||
          checkGeneration !== syncGeneration ||
          (!waitingForSync && announcedRevision > revision)
        )
          syncTimeoutId = setTimeout(sync, 0);
        else if (waitingForSync) syncTimeoutId = setTimeout(sync, retryDelay);
        // Restored writes waited for the first read. Send them now.
        else if (queued.length) syncTimeoutId = setTimeout(sync, 0);
        else if (buffered.length) scheduleWrite();
      });
  }

  const unsubscribe = doc.subscribeLocal((update) => {
    const first = !buffered.length;
    if (first) {
      base = localRevision;
      batchStarted = Date.now();
      if (unmerged) {
        buffered.push(unmerged);
        resumes = unmerged;
        unmerged = undefined;
      }
    }
    buffered.push(update);
    notePending(false);
    options.onBusy?.(true);
    if (!flight && first) scheduleWrite();
  });
  const resumed = () => {
    if (document.hidden) {
      if (visibleSinceSync) syncGeneration++;
      visibleSinceSync = false;
      // The page may never be shown again.
      reportPending();
    } else if (
      !visibleSinceSync ||
      waitingForSync ||
      Date.now() - lastChecked > STALE_AFTER_MS
    ) {
      sync(true);
    }
  };
  const online = () => sync(true);
  const offline = () => {
    waitingForSync = true;
    options.onStatus?.("offline");
    syncGeneration++;
  };
  const beforeUnload = (event: BeforeUnloadEvent) => {
    navigationStarted = Date.now();
    if (!hasUnsavedEdits() || options.onPending) return;
    event.preventDefault();
  };
  unsubscribeEvents = options.subscribe({
    connection(connected) {
      const lostConnection = wasConnected && !connected;
      wasConnected = connected;
      if (lostConnection) {
        // EventSource hides HTTP errors. Check access once before retrying the stream.
        syncGeneration++;
        sync();
      }
    },
    revision({ revision: next, update, guardedRevision }) {
      if (next <= revision) return;
      if (
        update &&
        revision >= 0 &&
        next === revision + 1 &&
        canMerge(guardedRevision) &&
        !waitingForSync &&
        !blocked &&
        !disposed &&
        !pageLeaving &&
        !document.hidden
      ) {
        try {
          doc.applyUpdate(update);
          trackSaved(update);
          acceptRevision(next);
          lastChecked = Date.now();
          return;
        } catch {
          // Fall back to state-vector sync if the delta cannot be applied.
        }
      }
      announcedRevision = Math.max(announcedRevision, next);
      if (!flight) sync();
    },
  });
  document.addEventListener("visibilitychange", resumed);
  window.addEventListener("focus", resumed);
  window.addEventListener("online", online);
  window.addEventListener("offline", offline);
  const pageHide = () => {
    pageLeaving = true;
    clearTimeout(syncTimeoutId);
    reportPending();
  };
  const pageShow = () => {
    if (!pageLeaving) return;
    pageLeaving = false;
    navigationStarted = 0;
    sync(true);
  };
  window.addEventListener("pagehide", pageHide);
  window.addEventListener("pageshow", pageShow);
  window.addEventListener("beforeunload", beforeUnload);
  options.onBusy?.(hasUnsavedEdits());
  reportPending();
  if (initial) {
    options.onDocument?.(doc);
    options.onStatus?.("local");
  }
  sync();
  return {
    /**
     * Stop the session. Unsent writes are reported once more, then dropped.
     */
    close() {
      if (disposed) return;
      reportPending();
      disposed = true;
      clearTimeout(syncTimeoutId);
      unsubscribe();
      unsubscribeEvents?.();
      document.removeEventListener("visibilitychange", resumed);
      window.removeEventListener("focus", resumed);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      window.removeEventListener("pagehide", pageHide);
      window.removeEventListener("pageshow", pageShow);
      window.removeEventListener("beforeunload", beforeUnload);

      if (!flight) {
        doc.destroy();
        saved?.destroy();
      }
    },
    document: doc,
    /**
     * Save everything typed so far.
     *
     * @returns The saved revision, or undefined if it could not be saved now.
     */
    flush: async () => {
      for (
        let round = 0;
        round < 3 && !blocked && !disposed && !document.hidden;
        round++
      ) {
        sync();
        await flight;
        if (!waitingForSync && revision >= 0 && !hasUnsavedEdits())
          return revision;
      }
      return undefined;
    },
    /** Latest saved revision included in `document`. */
    get revision() {
      return revision;
    },
  };
}
