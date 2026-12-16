import {
  createCollaborativeDocument,
  mergeCollaborationUpdates,
} from "../engine/collaboration";
import { createEditorId } from "../engine/id";

/**
 * - `connecting`: catching up with the server. Editing waits.
 * - `ready`: caught up. The editor can accept input.
 * - `offline`: the server cannot be reached. Retries continue.
 * - `conflict`: the server refused a write or a read. Retries have stopped.
 * - `reload`: this tab runs an outdated editor. Retries have stopped.
 */
export type SessionStatus =
  | "connecting"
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
  resumes?: SessionReplay;
};

/**
 * Edits that were saved together with someone else's, before this tab could read
 * the result. Typing that follows builds on them, so they are sent again.
 */
export type SessionReplay = {
  /** ID of the first write in the chain. */
  id: string;
  /** The repeated edits. */
  update: Uint8Array;
};

/** Everything needed to restore unsaved edits after a reload. */
export type SessionDraft = {
  revision: number;
  snapshot: Uint8Array;
  /** Sent to the server, but not confirmed. */
  pending?: SessionWrite;
  /** Typed after `pending` was sent. */
  buffered?: { base: number; update: Uint8Array; resumes?: SessionReplay };
};

type SharedDocument = ReturnType<typeof createCollaborativeDocument>;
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
 * step 2 is only needed after a gap, a reconnect, or a tab wake-up. After any of
 * those the editor is locked until it has caught up.
 *
 * The caller supplies the transport and the draft storage for one document.
 *
 * @param options.draft - Unsaved edits to restore.
 * @param options.commit - Save a batch. Set `appliedAsSent` on the result only
 *   if the saved document is exactly `base` plus this update.
 * @param options.catchUp - Read what is missing after `revision`.
 * @param options.subscribe - Listen for changes saved by any writer.
 * @param options.classifyError - Decide whether a failure is worth retrying.
 * @param options.saveDraft - Store unsaved edits. Called with undefined when
 *   everything is saved.
 * @param options.onRevision - The local document reached a newer saved revision.
 * @param options.onBusy - Whether unsaved edits exist.
 * @param options.onDocument - The document is loaded and can be shown.
 * @param options.onError - Retries stopped because of this error.
 */
export function openCollaborationSession(options: {
  draft?: SessionDraft;
  commit(
    write: SessionWrite,
  ): Promise<{ revision: number; appliedAsSent?: boolean }>;
  catchUp(request: {
    revision: number;
    vector?: Uint8Array;
  }): Promise<SessionUpdate>;
  subscribe(events: SessionEvents): () => void;
  classifyError?(error: unknown): "retry" | "blocked" | "reload";
  saveDraft?(draft: SessionDraft | undefined): void;
  onRevision?(next: number, previous: number): void;
  onStatus?(status: SessionStatus): void;
  onBusy?(busy: boolean): void;
  onDocument?(doc: SharedDocument): void;
  onError?(error: unknown): void;
}) {
  const { draft } = options;
  const doc = createCollaborativeDocument(
    draft ? { update: draft.snapshot } : undefined,
  );

  // Local edits move through two places: `buffered`, then `inflight`.
  /** Edits typed since the last batch was sent. */
  let buffered = draft?.buffered ? [draft.buffered.update] : [];
  /** Saved revision that the oldest buffered edit was typed on. */
  let base = draft?.buffered?.base ?? draft?.revision ?? -1;
  /** Batch sent to the server and not confirmed yet. */
  let inflight = draft?.pending;
  /** Saved edits that `buffered` repeats. */
  let resumes = draft?.buffered?.resumes;
  /**
   * A saved batch whose surrounding revisions are still missing here. Typing
   * that follows must be sent with it, because it builds on that text.
   */
  let unmerged: SessionReplay | undefined;

  // Saved revisions, from what is known to what is applied.
  /** Latest revision merged into the local document. */
  let revision = draft?.revision ?? -1;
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
  /** The editor is locked until a read succeeds. */
  let waitingForSync = true;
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

  const hasUnsavedEdits = () => Boolean(inflight || buffered.length);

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

  function saveDraft() {
    if (disposed) return;
    options.saveDraft?.(
      !hasUnsavedEdits()
        ? undefined
        : {
            buffered: buffered.length
              ? {
                  base,
                  resumes,
                  update: mergeCollaborationUpdates(buffered),
                }
              : undefined,
            pending: inflight,
            revision,
            snapshot: doc.snapshot(),
          },
    );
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

  /** Whether saved changes can be applied without disturbing unsaved edits. */
  function canMerge(guardedRevision: number | undefined) {
    // Keep the draft intact until the server checks local edits against a rewrite.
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
      options.onStatus?.("connecting");
    }
    if (flight) return;
    clearTimeout(syncTimeoutId);
    const checkGeneration = syncGeneration;
    let reading = false;
    flight = (async () => {
      if (!inflight && buffered.length) {
        inflight = {
          base,
          id: createEditorId(),
          resumes,
          update: mergeCollaborationUpdates(buffered),
        };
        buffered = [];
        resumes = undefined;
        saveDraft();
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
          if (!disposed && accepted.appliedAsSent && revision === sent.base)
            acceptRevision(accepted.revision);
          caughtUp = revision >= accepted.revision;
        } else if (revision < accepted.revision) {
          // An intervening rewrite may still be unseen. Keep the old base and
          // include this write when replaying dependent typing against it.
          const replay = {
            id: sent.resumes?.id ?? sent.id,
            update: sent.update,
          };
          if (buffered.length) {
            buffered.unshift(sent.update);
            resumes = replay;
          } else unmerged = replay;
        }
        inflight = undefined;
        saveDraft();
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
      const result = await options.catchUp({
        revision,
        ...(revision >= 0 ? { vector: doc.stateVector() } : {}),
      });
      reading = false;
      if (disposed || pageLeaving || !canMerge(result.guardedRevision)) return;
      // A streamed revision can arrive while this read is in flight.
      if (result.revision >= revision) {
        if (result.update) doc.applyUpdate(result.update);
        acceptRevision(result.revision);
        saveDraft();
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
                ? "connecting"
                : "offline",
        );
        if (blocked) {
          unsubscribeEvents?.();
          options.onError?.(error);
        }
        if (revision >= 0) options.onDocument?.(doc);
        saveDraft();
      })
      .finally(() => {
        flight = undefined;
        if (disposed) {
          doc.destroy();
          return;
        }
        options.onBusy?.(hasUnsavedEdits());
        if (blocked || pageLeaving) return;
        if (
          checkGeneration !== syncGeneration ||
          (!waitingForSync && announcedRevision > revision)
        )
          syncTimeoutId = setTimeout(sync, 0);
        else if (waitingForSync) syncTimeoutId = setTimeout(sync, retryDelay);
        else if (buffered.length) scheduleWrite();
      });
  }

  const unsubscribe = doc.subscribeLocal((update) => {
    const first = !buffered.length;
    if (first) {
      base = localRevision;
      batchStarted = Date.now();
      if (unmerged) {
        buffered.push(unmerged.update);
        resumes = unmerged;
        unmerged = undefined;
      }
    }
    buffered.push(update);
    options.onBusy?.(true);
    saveDraft();
    if (!flight && first) scheduleWrite();
  });
  const resumed = () => {
    if (document.hidden) {
      if (visibleSinceSync) syncGeneration++;
      visibleSinceSync = false;
      saveDraft();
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
    saveDraft();
  };
  const beforeUnload = (event: BeforeUnloadEvent) => {
    navigationStarted = Date.now();
    if (!hasUnsavedEdits()) return;
    saveDraft();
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
          acceptRevision(next);
          saveDraft();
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
    saveDraft();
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
  sync();
  return {
    /** Stop the session. Unsaved edits stay in the stored draft. */
    close() {
      if (disposed) return;
      saveDraft();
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

      if (!flight) doc.destroy();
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
