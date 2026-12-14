import {
  createCollaborativeDocument,
  mergeCollaborationUpdates,
} from "../engine/collaboration";
import { createEditorId } from "../engine/id";

export type SessionStatus =
  | "connecting"
  | "ready"
  | "offline"
  | "conflict"
  | "reload";
export type SessionUpdate = {
  revision: number;
  update?: Uint8Array;
  guardedRevision?: number;
};
export type SessionEvents = {
  revision(event: SessionUpdate): void;
  connection(connected: boolean): void;
};
export type SessionWrite<C = never> =
  | { kind: "update"; id: string; base: number; update: Uint8Array }
  | { kind: "command"; id: string; command: C };
export type SessionDraft<C = never> = {
  revision: number;
  snapshot: Uint8Array;
  pending?: SessionWrite<C>;
  buffered?: { base: number; update: Uint8Array };
};
type SharedDocument = ReturnType<typeof createCollaborativeDocument>;

const initialSyncRetryMs = 1250;
const staleAfterMs = 2500;
const soloBatchMs = 100;
const sharedBatchMs = 25;
const peerActivityMs = 10_000;

/** Open one browser editor. The caller binds its transport and draft store to the document ID. */
export function openCollaborationSession<Command = never>(options: {
  draft?: SessionDraft<Command>;
  commit(
    write: SessionWrite<Command>,
  ): Promise<{ revision: number; appliedAsSent?: boolean }>;
  catchUp(request: {
    revision: number;
    vector?: Uint8Array;
  }): Promise<SessionUpdate>;
  subscribe(events: SessionEvents): () => void;
  classifyError?(error: unknown): "retry" | "blocked" | "reload" | "conflict";
  saveDraft?(draft: SessionDraft<Command> | undefined): void;
  onRevision?(next: number, previous: number): void;
  onStatus?(status: SessionStatus): void;
  onBusy?(busy: boolean): void;
  onDocument?(doc: SharedDocument): void;
  onConnection?(connected: boolean): void;
  onError?(error: unknown): void;
  onCommandAccepted?(command: Command, id: string): void;
  onCommandRejected?(command: Command, error: unknown): void;
}) {
  const { draft } = options;
  const doc = createCollaborativeDocument(
    draft ? { update: draft.snapshot } : undefined,
  );
  let buffered = draft?.buffered ? [draft.buffered.update] : [];
  let revision = draft?.revision ?? -1;
  let localRevision = revision;
  let announcedRevision = revision;
  let inflight = draft?.pending;
  let base = draft?.buffered?.base ?? revision;
  let flight: Promise<void> | undefined;
  let unsubscribeEvents: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  let pageLeaving = false;
  let navigationStarted = 0;
  let blocked = false;
  let waitingForSync = true;
  let syncGeneration = 0;
  let lastChecked = 0;
  let retryDelay = initialSyncRetryMs;

  let visibleSinceSync = !document.hidden;
  let wasConnected = false;
  let peerActiveUntil = 0;
  let lastReceipt = -1;
  let unmergedUpdate: Uint8Array | undefined;
  let batchStarted = 0;

  function scheduleWrite() {
    clearTimeout(timer);
    const now = Date.now();
    const delay = now < peerActiveUntil ? sharedBatchMs : soloBatchMs;
    timer = setTimeout(sync, Math.max(0, batchStarted + delay - now));
  }

  function notePeerActivity() {
    peerActiveUntil = Date.now() + peerActivityMs;
    if (!flight && buffered.length) scheduleWrite();
  }

  function saveDraft() {
    if (disposed) return;
    options.saveDraft?.(
      !inflight && !buffered.length
        ? undefined
        : {
            buffered: buffered.length
              ? { base, update: mergeCollaborationUpdates(buffered) }
              : undefined,
            pending: inflight,
            revision,
            snapshot: doc.snapshot(),
          },
    );
  }

  function acceptRevision(next: number) {
    // Initial loads and reconnects can span old edits. During a write the
    // receipt below distinguishes a peer's edit from our own early SSE echo.
    if (!waitingForSync && !inflight && next > revision && next !== lastReceipt)
      notePeerActivity();
    if (next !== revision) options.onRevision?.(next, revision);
    revision = next;
    if (next >= lastReceipt) unmergedUpdate = undefined;
    localRevision = Math.max(localRevision, next);
  }

  function canMerge(guardedRevision: number | undefined) {
    // Keep the draft intact until the server checks local edits against a rewrite.
    return (
      (!inflight && !buffered.length) ||
      (guardedRevision !== undefined && guardedRevision <= revision)
    );
  }

  function canSubmit() {
    return (
      !disposed && !inflight && !buffered.length && !waitingForSync && !blocked
    );
  }

  function sync(lock = false) {
    if (disposed || pageLeaving || blocked || document.hidden) return;
    if (lock) {
      if (!waitingForSync) syncGeneration++;
      waitingForSync = true;
      options.onStatus?.("connecting");
    }
    if (flight) return;
    clearTimeout(timer);
    const checkGeneration = syncGeneration;
    let reading = false;
    flight = (async () => {
      if (!inflight && buffered.length) {
        inflight = {
          base,
          id: createEditorId(),
          kind: "update",
          update: mergeCollaborationUpdates(buffered),
        };
        buffered = [];
        saveDraft();
      }
      let caughtUp = false;
      if (inflight) {
        const sent = inflight;
        try {
          const before = revision;
          const accepted = await options.commit(sent);
          lastReceipt = accepted.revision;
          if (
            !waitingForSync &&
            (lastReceipt > before + 1 || revision > lastReceipt)
          )
            notePeerActivity();
          if (sent.kind === "update" && accepted.revision === sent.base + 1) {
            // SSE may already have advanced localRevision. Queued edits still
            // depend on this write even when its receipt arrives second.
            localRevision = Math.max(localRevision, accepted.revision);
            if (base === sent.base) base = accepted.revision;
            // Advance only across a contiguous, unchanged write or a delta
            // already merged from the stream. A receipt alone is insufficient.
            if (!disposed && accepted.appliedAsSent && revision === sent.base)
              acceptRevision(accepted.revision);
            caughtUp = revision >= accepted.revision;
          } else if (sent.kind === "update" && revision < accepted.revision) {
            // An intervening rewrite may still be unseen. Keep the old base and
            // include this write when replaying dependent typing against it.
            if (buffered.length) buffered.unshift(sent.update);
            else unmergedUpdate = sent.update;
          }
        } catch (error) {
          if (
            options.classifyError?.(error) !== "conflict" ||
            sent.kind === "update"
          )
            throw error;
          if (!disposed) options.onCommandRejected?.(sent.command, error);
          inflight = undefined;
          saveDraft();
        }
        if (inflight) {
          if (!disposed && sent.kind === "command")
            options.onCommandAccepted?.(sent.command, sent.id);
          inflight = undefined;
          saveDraft();
        }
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
      retryDelay = initialSyncRetryMs;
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
          (retryDelay === initialSyncRetryMs ||
            Date.now() - navigationStarted < 2_000);
        if (!blocked)
          retryDelay = retryRead
            ? 1_000
            : Math.min(Math.max(retryDelay, initialSyncRetryMs) * 2, 15_000);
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
        options.onBusy?.(Boolean(inflight || buffered.length));
        if (blocked || pageLeaving) return;
        if (
          checkGeneration !== syncGeneration ||
          (!waitingForSync && announcedRevision > revision)
        )
          timer = setTimeout(sync, 0);
        else if (waitingForSync) timer = setTimeout(sync, retryDelay);
        else if (buffered.length) scheduleWrite();
      });
  }

  const unsubscribe = doc.subscribeLocal((update) => {
    const first = !buffered.length;
    if (first) {
      base = localRevision;
      batchStarted = Date.now();
      if (unmergedUpdate) {
        buffered.push(unmergedUpdate);
        unmergedUpdate = undefined;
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
      Date.now() - lastChecked > staleAfterMs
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
    if (!buffered.length && !inflight) return;
    saveDraft();
    event.preventDefault();
  };
  unsubscribeEvents = options.subscribe({
    connection(connected) {
      options.onConnection?.(connected);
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
    clearTimeout(timer);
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
  options.onBusy?.(Boolean(inflight || buffered.length));
  sync();
  return {
    get canSubmit() {
      return canSubmit();
    },
    close() {
      if (disposed) return;
      saveDraft();
      disposed = true;
      clearTimeout(timer);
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
    flush: async () => {
      for (
        let round = 0;
        round < 3 && !blocked && !disposed && !document.hidden;
        round++
      ) {
        sync();
        await flight;
        if (!waitingForSync && revision >= 0 && !inflight && !buffered.length)
          return revision;
      }
      return undefined;
    },
    refresh: () => sync(),
    get revision() {
      return revision;
    },
    submit(command: Command) {
      if (!canSubmit()) return false;
      options.onBusy?.(true);
      inflight = { command, id: createEditorId(), kind: "command" };
      saveDraft();
      sync();
      return true;
    },
  };
}
