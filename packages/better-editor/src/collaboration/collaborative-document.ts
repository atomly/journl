import {
  createLiveReplica,
  diffCollaborationSnapshots,
  type Replica,
} from "../engine/collaboration";
import { createEditorId } from "../engine/id";
import { AdapterReadError } from "../serialization/tiptap";
import type { DocumentBlock, DocumentOperation } from "../spec/reader";
import type { BlockOf, DocumentDefinition, OperationOf } from "../spec/types";
import {
  DocumentError,
  type DocumentSnapshot,
  type DocumentTransport,
  type DocumentWrite,
  decodeBytes,
  encodeBytes,
  stateVectorOf,
} from "./document-transport";
import type { EditStorage, UnsentEdits } from "./edit-storage";
import { addIfClean, join, replayEdits } from "./replay";

/** How long typing collects before it is sent. */
const BATCH_MS = 100;
/** Delay before a failed request is tried again. It doubles each time. */
const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 15_000;
/** How long edits wait for what closed tabs left. */
const MAX_TAKE_MS = 2000;
/**
 * Documents that stay in memory after they closed. The page they were on can
 * still hold an older copy, for example when someone goes back to it.
 */
const MAX_RECENT = 32;

export type CollaborativeDocumentOptions<D extends DocumentDefinition> = {
  definition: D;
  /** The saved copy to start from. Send it with the rest of the page. */
  snapshot: DocumentSnapshot;
  transport: DocumentTransport;
  /** Keeps unsent edits on the device. Without it, they are lost on reload. */
  storage?: EditStorage;
};

/** One document that can be edited at once, and saves itself. */
export type SyncedDocument<D extends DocumentDefinition> = {
  readonly id: string;
  readonly definition: D;
  blocks(): BlockOf<D>[];
  /**
   * Apply all operations or none.
   *
   * @returns Whether anything changed.
   * @throws If the edits of this document were discarded.
   */
  edit(operations: readonly OperationOf<D>[]): boolean;
  /**
   * Send edits as they are made, and follow other writers.
   *
   * @returns A function that stops following. Edits are still sent.
   */
  sync(): () => void;
  /**
   * Resolves when every edit made so far is saved.
   *
   * @throws If that fails. The edits stay queued.
   */
  flush(): Promise<void>;
};

export type SaveState = {
  /** Whether any edit is not saved yet. */
  unsaved: boolean;
  /** One that stopped a document comes before one that is tried again. */
  error?: SaveError;
};

export type SaveError = {
  /**
   * - `unreachable`: a request failed. It is tried again.
   * - `outdated`, `refused`, `missing`: see `DocumentError`. This document
   *   stopped saving.
   */
  kind: DocumentError["reason"] | "unreachable";
  documentId: string;
  /** The document with the unsaved edits, for example to copy their text. */
  blocks(): DocumentBlock[];
  /** Delete the unsaved edits. Open the document again to go on. */
  discard(): Promise<void>;
};

type Options = CollaborativeDocumentOptions<DocumentDefinition>;
/** The document behind every view that shows it. */
type Live = ReturnType<typeof openLive>;
/** An unsent edit, made on the saved copy and the edits before it. */
type Edit = {
  /** Names this content. It changes when the edit grows. */
  id: string;
  update: Uint8Array;
  /** Nothing may be added or changed any more, because it may have been sent. */
  sealed: boolean;
  /** When more typing no longer joins this edit. */
  dueAt: number;
};
/** What closed tabs left. It is sent as it is, before anything typed here. */
type LeftEdits = {
  records: readonly UnsentEdits[];
  /** The edits that are on screen already, as one update. */
  shown?: Uint8Array;
};

const liveBehind = new WeakMap<object, () => Live>();

/**
 * Edit one saved document together with others.
 *
 * It can be edited at once and stays editable without a connection. Edits are
 * sent in batches, tried again after a failure, and merged with what others
 * saved. Documents with the same ID and `storage` share their edits.
 *
 * Creating one does nothing yet, so it is safe while rendering.
 */
export function createCollaborativeDocument<const D extends DocumentDefinition>(
  options: CollaborativeDocumentOptions<D>,
): SyncedDocument<D>;
export function createCollaborativeDocument(options: Options): unknown {
  let opened: Live | undefined;
  const live = () => {
    opened ??= findLive(options);
    return opened;
  };
  const document = {
    blocks: () => live().doc.blocks(),
    definition: options.definition,
    edit: (operations: readonly DocumentOperation[]) => live().edit(operations),
    flush: () => live().flush(),
    id: options.snapshot.documentId,
    sync: () => live().sync(),
  };
  liveBehind.set(document, live);
  return document;
}

/** The shared state that an editor binds to. */
export function replicaOf<D extends DocumentDefinition>(
  document: SyncedDocument<D>,
): Replica<D>;
export function replicaOf(document: object): unknown {
  return find(document).doc;
}

/**
 * @param listener - Called when the document's edits were discarded.
 * @returns A function that stops listening.
 */
export function onDiscard(document: object, listener: () => void) {
  const { discarded } = find(document);
  discarded.add(listener);
  return () => void discarded.delete(listener);
}

/** Show a newer saved copy, for example from a page query that ran again. */
export function offerSnapshot(document: object, snapshot: DocumentSnapshot) {
  find(document).offer(snapshot);
}

function find(document: object) {
  const live = liveBehind.get(document);
  if (!live) throw new TypeError("Not a collaborative document");
  return live();
}

/** Everything in this tab that uses one storage. */
type Shared = {
  documents: Map<string, WeakRef<Live>>;
  /** Shown, or with unsent edits. */
  active: Set<Live>;
  /** The last ones opened, oldest first. Others can be collected as garbage. */
  recent: Set<Live>;
  /** What closed tabs left, by document, until that document opens. */
  left: Promise<Map<string, UnsentEdits[]>>;
  listeners: Set<() => void>;
  state: SaveState;
};
const sharedBy = new WeakMap<EditStorage, Shared>();

function share(storage: EditStorage): Shared {
  const existing = sharedBy.get(storage);
  if (existing) return existing;
  const shared: Shared = {
    active: new Set(),
    documents: new Map(),
    left: Promise.resolve(new Map()),
    listeners: new Set(),
    recent: new Set(),
    state: { unsaved: false },
  };
  sharedBy.set(storage, shared);
  storage.onClear(() => {
    shared.left = Promise.resolve(new Map());
    shared.recent.clear();
    for (const live of [...shared.active]) live.drop();
  });
  takeLeft(storage, shared);
  return shared;
}

/** Collect what tabs left that closed since the last time. */
function takeLeft(storage: EditStorage, shared: Shared) {
  const before = shared.left;
  const left = (async () => {
    const all = new Map(await before);
    // A device that is blocked or never answers must not hold up saving. What
    // it hands over later is sent the next time the page loads.
    const taken = await Promise.race([
      storage.take().catch(() => []),
      new Promise<UnsentEdits[]>((resolve) =>
        setTimeout(resolve, MAX_TAKE_MS, []),
      ),
    ]);
    for (const edits of taken)
      all.set(edits.documentId, [...(all.get(edits.documentId) ?? []), edits]);
    return all;
  })();
  shared.left = left;
  return left;
}

function publish(shared: Shared) {
  const errors = [...shared.active].flatMap((live) => live.error ?? []);
  const error =
    errors.find(({ kind }) => kind !== "unreachable") ?? errors.at(0);
  const unsaved = [...shared.active].some((live) => live.unsaved);
  if (error === shared.state.error && unsaved === shared.state.unsaved) return;
  shared.state = { unsaved, ...(error && { error }) };
  for (const listener of [...shared.listeners]) listener();
}

/** Whether everything that uses `storage` is saved. */
export const saveStateOf = (storage: EditStorage) => share(storage).state;

/** @returns A function that stops listening. */
export function onSaveState(storage: EditStorage, listener: () => void) {
  const { listeners } = share(storage);
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Send what closed tabs left, even if nobody opens those documents again.
 * Failures are tried again and show in the save state.
 */
export async function sendUnsentEdits<const D extends DocumentDefinition>({
  storage,
  ...options
}: Omit<CollaborativeDocumentOptions<D>, "snapshot"> & {
  storage: EditStorage;
}) {
  for (const left of (await takeLeft(storage, share(storage))).values()) {
    const snapshot = left.at(-1)?.edits.at(-1)?.snapshot;
    if (!snapshot) continue;
    const document = createCollaborativeDocument({
      ...options,
      snapshot,
      storage,
    });
    const stop = document.sync();
    // One at a time, so a long list does not hold up the page.
    await document.flush().catch(() => {});
    stop();
  }
}

function findLive(options: Options): Live {
  if (!options.storage) return openLive(options);
  const { documents, recent } = share(options.storage);
  const { documentId } = options.snapshot;
  let live = documents.get(documentId)?.deref();
  if (live && !live.ended) live.offer(options.snapshot);
  else {
    if (live) recent.delete(live);
    live = openLive(options);
    documents.set(documentId, new WeakRef(live));
  }
  recent.delete(live);
  recent.add(live);
  const [oldest] = recent;
  if (oldest && recent.size > MAX_RECENT) recent.delete(oldest);
  return live;
}

function openLive({
  definition,
  snapshot: initial,
  storage,
  transport,
}: Options) {
  const { documentId } = initial;
  /** What the editor shows: the saved copy with every unsent edit. */
  let doc: ReturnType<typeof createLiveReplica>;
  try {
    doc = createLiveReplica({ definition, update: decodeBytes(initial.state) });
  } catch (cause) {
    throw AdapterReadError.from(initial, cause);
  }
  const shared = storage && share(storage);
  /**
   * The latest saved copy that this tab knows. It only changes together with
   * `queue`, and never while an edit made on it may have been sent.
   */
  let saved: { revision: number; state: Uint8Array } = {
    revision: initial.revision,
    state: decodeBytes(initial.state),
  };
  let left: LeftEdits | undefined;
  /** Edits typed here, oldest first. */
  let queue: Edit[] = [];
  /** `saved` as it is sent and stored. Encoding it costs its size. */
  let encoded: DocumentSnapshot | undefined = initial;

  let views = 0;
  /** Someone called `sync`, so edits are sent without being asked for. */
  let automatic = false;
  let stopFollowing: (() => void) | undefined;
  /** The latest revision anyone announced. */
  let announced = initial.revision;
  /** Whether `saved` may be old without anyone announcing it. */
  let unread = false;

  let running: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryMs = FIRST_RETRY_MS;
  let error: SaveError | undefined;
  let ended = false;
  const discarded = new Set<() => void>();

  const isUnsaved = () => queue.length > 0 || left !== undefined;
  const isBehind = () => unread || announced > saved.revision;
  const isStopped = () =>
    ended || (error !== undefined && error.kind !== "unreachable");

  function snapshot() {
    encoded ??= {
      documentId,
      revision: saved.revision,
      state: encodeBytes(saved.state),
    };
    return encoded;
  }

  function changed() {
    if (!shared) return;
    if (!ended && (views || isUnsaved() || running || error))
      shared.active.add(live);
    else shared.active.delete(live);
    publish(shared);
  }

  // Keeping edits on the device.
  const ownId = createEditorId();
  /** Records of closed tabs that are saved or discarded. */
  const finished: string[] = [];
  let storing: Promise<void> | undefined;
  let stored = false;
  /** What is on the device differs from `queue`. */
  let unstored = false;

  /** Each write includes the ones it builds on, so it can be merged alone. */
  function store() {
    if (!storage) return;
    unstored = false;
    if (!queue.length) return stored ? storage.remove(ownId) : undefined;
    stored = true;
    let resumes = left?.shown;
    const edits = queue.map((edit) => {
      const update = join(resumes, edit.update);
      const write = writeOf({ id: edit.id, resumes, update });
      resumes = update;
      return { snapshot: snapshot(), write };
    });
    return storage.put({ documentId, edits, id: ownId });
  }

  /** Typing is stored as fast as the device takes it, always the latest. */
  function keep() {
    unstored = true;
    askBeforeLeaving();
    if (!storage) return;
    storing ??= (async () => {
      try {
        while (unstored) {
          await store();
          for (const id of finished.splice(0)) await storage.remove(id);
        }
      } catch {
        // Full or blocked. The edits are still in memory, and are sent.
        unstored = true;
      }
      storing = undefined;
      askBeforeLeaving();
    })();
  }

  const beforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();
  /** The page may never run again. Do not wait for what is being stored. */
  const leaving = () => {
    if (unstored) void store()?.catch(() => {});
  };
  /** Ask only while an edit is neither saved nor on the device. */
  function askBeforeLeaving() {
    if (typeof window === "undefined") return;
    // Adding the same listener again does nothing.
    if (queue.length && (unstored || storing || !storage)) {
      window.addEventListener("beforeunload", beforeLeaving);
      window.addEventListener("pagehide", leaving);
    } else {
      window.removeEventListener("beforeunload", beforeLeaving);
      window.removeEventListener("pagehide", leaving);
    }
  }

  // Typing.
  const stopListening = doc.subscribeLocal((update) => {
    const last = queue.at(-1);
    if (last && !last.sealed) {
      last.update = join(last.update, update);
      last.id = createEditorId();
    } else
      queue.push({
        dueAt: Date.now() + BATCH_MS,
        id: createEditorId(),
        sealed: false,
        update,
      });
    keep();
    changed();
    if (automatic) scheduleEdits();
  });

  const restored = shared?.left.then((all) => {
    const records = all.get(documentId);
    if (!records || ended) return;
    all.delete(documentId);
    restore(records);
    keep();
    changed();
  });

  /** Show what closed tabs left, where that is possible before it is saved. */
  function restore(records: readonly UnsentEdits[]) {
    const edits = records.flatMap((record) => record.edits);
    for (const edit of edits) offer(edit.snapshot);
    let { state } = saved;
    let shown: Uint8Array | undefined;
    for (const { snapshot, write } of edits) {
      const read = readWrite(snapshot, write);
      const added = read && addIfClean({ ...read, definition, state });
      if (!added) continue;
      state = added;
      shown = join(shown, read.update);
    }
    if (shown) {
      // What was typed here before does not build on the restored edits.
      const typed = replayEdits({
        definition,
        from: saved.state,
        onto: state,
        updates: queue.map(({ update }) => update),
      });
      show(typed.state);
      queue = withUpdates(queue, typed.updates);
    }
    left = { records, shown };
  }

  /** One update, so an editor keeps its cursor in a rebuilt block. */
  function show(state: Uint8Array) {
    doc.applyUpdate(diffCollaborationSnapshots(doc.snapshot(), state));
  }

  /**
   * Take over a newer saved copy. Nothing in here waits, so no key lands
   * halfway through.
   *
   * @param later - Unsent edits that the copy does not have.
   * @param sent - Edits before those, which it has.
   * @param isExact - Whether the later edits were made on exactly this copy.
   */
  function accept(
    next: typeof saved,
    later: Edit[],
    sent?: Uint8Array,
    isExact = false,
  ) {
    if (isExact) queue = later;
    else {
      const replayed = replayEdits({
        definition,
        from: saved.state,
        onto: next.state,
        saved: sent,
        updates: later.map(({ update }) => update),
      });
      show(replayed.state);
      queue = withUpdates(later, replayed.updates);
    }
    saved = next;
    encoded = undefined;
  }

  /** Someone opened this document with a copy that may be newer. */
  function offer({ revision, state }: DocumentSnapshot) {
    if (revision <= saved.revision || ended) return;
    announced = Math.max(announced, revision);
    // Requests are about the copy they were sent with.
    if (running || isUnsaved()) return;
    try {
      accept({ revision, state: decodeBytes(state) }, []);
    } catch {
      unread = true;
    }
  }

  function writeOf({
    id,
    resumes,
    update,
  }: Pick<Edit, "id" | "update"> & { resumes?: Uint8Array }): DocumentWrite {
    return {
      base: saved.revision,
      documentId,
      id,
      stateVector: stateVectorOf(snapshot()),
      update: encodeBytes(update),
      ...(resumes && { resumes: encodeBytes(resumes) }),
    };
  }

  /** @param base - The copy that the write was made on. */
  async function commit(write: DocumentWrite, base: DocumentSnapshot) {
    const receipt = await transport.commit(write);
    if (receipt.saved) return receipt.latest;
    const retried = await transport.commit({ ...write, baseState: base.state });
    if (!retried.saved) throw new DocumentError("refused");
    return retried.latest;
  }

  /** Send what closed tabs left. The document changes once, at the end. */
  async function sendLeft({ records, shown }: LeftEdits) {
    let { revision, state } = saved;
    for (const { snapshot, write } of records.flatMap(({ edits }) => edits)) {
      const has = { documentId, revision, state: encodeBytes(state) };
      const stateVector = stateVectorOf(has);
      const latest = await commit({ ...write, stateVector }, snapshot);
      revision = latest.revision;
      state = join(state, decodeBytes(latest.update ?? write.update));
    }
    if (ended) return;
    settle(() => accept({ revision, state }, queue, shown));
    left = undefined;
    finished.push(...records.map(({ id }) => id));
    keep();
  }

  async function sendEdit(edit: Edit) {
    edit.sealed = true;
    const latest = await commit(writeOf(edit), snapshot());
    if (ended) return;
    const { revision } = latest;
    const later = queue.slice(1);
    // Without an update, the later edits were made on exactly this copy.
    const isExact = latest.update === undefined;
    const change = isExact ? edit.update : decodeBytes(latest.update ?? "");
    const state = join(saved.state, change);
    settle(() => accept({ revision, state }, later, edit.update, isExact));
    keep();
  }

  async function read() {
    const latest = await transport.read(documentId, stateVectorOf(snapshot()));
    if (ended) return;
    const { revision, update } = latest;
    if (revision > saved.revision)
      settle(() =>
        accept(
          {
            revision,
            state: update
              ? join(saved.state, decodeBytes(update))
              : saved.state,
          },
          queue,
        ),
      );
    unread = false;
    announced = saved.revision;
  }

  /** The same answer would fail again, so do not ask for it again. */
  function settle(work: () => void) {
    try {
      work();
    } catch (cause) {
      throw new DocumentError("refused", { cause });
    }
  }

  /** Send what is unsaved, or else read what is missing. */
  async function catchUp() {
    await restored;
    if (isStopped()) return;
    if (left) await sendLeft(left);
    let [edit] = queue;
    while (edit && !isStopped()) {
      await sendEdit(edit);
      [edit] = queue;
      // Typing that arrived meanwhile waits for the rest of its batch.
      if (edit && edit.dueAt > Date.now()) return;
    }
    if (isBehind() && !isStopped()) await read();
  }

  function run() {
    clearTimeout(timer);
    timer = undefined;
    running ??= catchUp()
      .then(() => {
        retryMs = FIRST_RETRY_MS;
        if (error?.kind === "unreachable") error = undefined;
      })
      .catch((cause: unknown) => {
        if (ended) return;
        if (cause instanceof DocumentError) stop(cause.reason);
        else if (isUnsaved()) error ??= saveError("unreachable");
        throw cause;
      })
      .finally(() => {
        running = undefined;
        changed();
        if (isStopped() || !automatic) return;
        if (error || (isBehind() && !queue.length)) {
          schedule(retryMs);
          retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
        } else if (queue.length) scheduleEdits();
      });
    changed();
    return running;
  }

  /** Run in the background, unless that is already planned for sooner. */
  function schedule(delay: number) {
    if (running || isStopped()) return;
    if (delay === 0) clearTimeout(timer);
    else if (timer !== undefined) return;
    timer = setTimeout(() => void run().catch(() => {}), delay);
  }

  function scheduleEdits() {
    const [edit] = queue;
    // Zero would replace a planned retry.
    if (edit) schedule(Math.max(1, edit.dueAt - Date.now()));
  }

  function stop(kind: DocumentError["reason"]) {
    clearTimeout(timer);
    error = saveError(kind);
  }

  function saveError(kind: SaveError["kind"]): SaveError {
    return {
      blocks: () => doc.blocks(),
      discard: async () => {
        drop();
        await storing;
      },
      documentId,
      kind,
    };
  }

  /** Forget the unsent edits and stop for good. */
  function drop() {
    if (ended) return;
    ended = true;
    finished.push(...(left?.records.map(({ id }) => id) ?? []));
    left = undefined;
    queue = [];
    error = undefined;
    clearTimeout(timer);
    stopListening();
    stopFollowing?.();
    keep();
    changed();
    for (const listener of [...discarded]) listener();
  }

  const live = {
    discarded,
    doc,
    drop,
    edit(operations: readonly DocumentOperation[]) {
      if (ended) throw new DocumentError("refused");
      return doc.edit(operations) !== undefined;
    },
    get ended() {
      return ended;
    },
    get error() {
      return error;
    },
    async flush() {
      await restored;
      // A request that already runs may have started before the last edit.
      do {
        if (ended) throw new DocumentError("refused");
        if (error && isStopped())
          throw new DocumentError(
            error.kind === "unreachable" ? "refused" : error.kind,
          );
        await (isUnsaved() ? run() : running);
      } while (isUnsaved());
    },
    offer,
    sync() {
      views++;
      automatic = true;
      let wasConnected = false;
      stopFollowing ??= transport.subscribe?.(documentId, {
        connected(connected) {
          // It can drop because the document is gone or the session ended.
          // Only a request can tell.
          const dropped = wasConnected && !connected;
          wasConnected = connected;
          if (dropped) unread = true;
          else if (!connected || !isUnsaved()) return;
          retryMs = FIRST_RETRY_MS;
          schedule(0);
        },
        update(latest) {
          if (latest.revision <= saved.revision || ended) return;
          announced = Math.max(announced, latest.revision);
          // Requests bring whatever else was saved along.
          if (running || isUnsaved()) return;
          const { revision, update } = latest;
          if (update && revision === saved.revision + 1)
            try {
              const state = join(saved.state, decodeBytes(update));
              accept({ revision, state }, []);
              return;
            } catch {
              // Reading compares both sides, so it repairs any gap.
              unread = true;
            }
          schedule(0);
        },
      });
      if (!transport.subscribe) unread = true;
      const start = () => {
        if (isUnsaved() || isBehind()) schedule(0);
      };
      if (restored) void restored.then(start);
      else start();
      changed();
      let following = true;
      return () => {
        if (!following) return;
        following = false;
        views--;
        if (!views) {
          stopFollowing?.();
          stopFollowing = undefined;
        }
        changed();
      };
    },
    get unsaved() {
      return isUnsaved();
    },
  };
  return live;
}

/** @returns Undefined if what the device returned is damaged. */
function readWrite(snapshot: DocumentSnapshot, write: DocumentWrite) {
  try {
    return {
      from: decodeBytes(snapshot.state),
      resumes: write.resumes ? decodeBytes(write.resumes) : undefined,
      update: decodeBytes(write.update),
    };
  } catch {
    return undefined;
  }
}

function withUpdates(edits: readonly Edit[], updates: readonly Uint8Array[]) {
  return edits.map((edit, index) => ({
    ...edit,
    update: updates[index] ?? edit.update,
  }));
}
