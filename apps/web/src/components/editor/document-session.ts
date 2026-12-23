import { rebaseOnto } from "@acme/better-editor/collaboration/rebase";
import {
  openCollaborationSession,
  type SessionSnapshot,
  type SessionStart,
  type SessionStatus,
} from "@acme/better-editor/collaboration/session";
import type { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { createCollaborativeDocument as openReplica } from "@acme/better-editor/engine/collaboration";
import { createEditorId } from "@acme/better-editor/engine/id";
import { journlDocument } from "@acme/document/definition";
import { emptyDocumentState } from "@acme/document/empty-document";
import type { DocumentWriter } from "~/ai/client/document-edit-session";
import type { DocumentEvent } from "~/documents/events";
import { documentProtocol } from "~/documents/protocol";
import type { useTRPCClient } from "~/trpc/react";
import {
  decodeUpdate,
  encodeUpdate,
  subscribeToDocumentEvents,
} from "./document-events";
import type { EditorWrites } from "./editor-writes";
import { errorCode } from "./error-code";
import {
  type LocalEditKeeper,
  type LocalEdits,
  openLocalEdits,
} from "./local-edits/local-edits";

type Client = ReturnType<typeof useTRPCClient>;
type TimeoutId = ReturnType<typeof setTimeout>;

/** Saved document returned when a place in the app is opened for editing. */
export type SavedDocument = {
  documentId: string;
  guardedRevision: number;
  revision: number;
  state: string;
  /** False for a journal date that has no entry yet. */
  persisted?: boolean;
};

type OpenedDocument = Omit<SavedDocument, "state"> & {
  /** Null confirms the supplied document and revision are still current. */
  state: string | null;
};

/**
 * A place in the app that shows one document, such as a page or a journal date.
 *
 * This is all that differs between document types. To make a new type editable,
 * describe it here and render `view.doc`.
 */
export type DocumentSource = {
  /** Stable and unique per place. */
  id: string;
  /** Where the header links to when a save needs attention. */
  href: string;
  /**
   * The place has no document yet, such as an empty journal date. A new one is
   * shown at once, and `open` receives its ID with `persisted: false` so the
   * server can reserve it.
   */
  empty?: boolean;
  /** Find the document and return its saved state. */
  open(
    api: Client,
    known?: Pick<SavedDocument, "documentId" | "revision" | "persisted">,
  ): Promise<OpenedDocument>;
};

/** Edits typed on a document that turned out to be another one. */
type Carried = {
  base: ReturnType<
    ReturnType<typeof openReplica<typeof journlDocument>>["blocks"]
  >;
  local: Carried["base"];
};

function blocksOf(snapshot: Uint8Array) {
  const replica = openReplica({ definition: journlDocument, update: snapshot });
  try {
    return replica.blocks();
  } finally {
    replica.destroy();
  }
}

/** What the UI shows for a document. */
export type DocumentView = {
  status: SessionStatus;
  /** Whether typing is accepted now. */
  editable: boolean;
  /** The shared document to mount. Absent until it has loaded. */
  doc?: ReturnType<typeof createCollaborativeDocument<typeof journlDocument>>;
  documentId?: string;
  /** Whether the document exists for the rest of the app, such as in lists. */
  persisted: boolean;
  /** Lets an agent save to this document. */
  writer?: DocumentWriter;
};

type Listener = {
  view(view: DocumentView): void;
  /** Document events other than edits, which the session already applies. */
  event?(event: DocumentEvent): void;
};

export type DocumentSession = ReturnType<typeof createDocumentSession>;

/** The last saved state of a document that is no longer on screen. */
type RecentDocument = {
  documentId: string;
  persisted: boolean;
  saved: SessionSnapshot;
};

/** A local save can finish after the feed returned the same document. */
function recentDocument(
  cached?: RecentDocument,
  feed?: SavedDocument,
): RecentDocument | undefined {
  if (
    !feed ||
    (cached?.documentId === feed.documentId &&
      cached.saved.revision >= feed.revision)
  )
    return cached;
  return {
    documentId: feed.documentId,
    persisted: feed.persisted ?? true,
    saved: { revision: feed.revision, snapshot: decodeUpdate(feed.state) },
  };
}

/** Sessions and recent documents of one signed-in user, by source ID. */
type Registry = {
  sessions: Map<string, DocumentSession>;
  recent: Map<string, RecentDocument>;
  /** Unsent writes kept on this device. Absent outside a browser. */
  local?: LocalEdits;
};

/** Recent documents reopen instantly, for example when scrolling the Journal. */
const MAX_RECENT_DOCUMENTS = 32;
const MAX_RECENT_BYTES = 512 * 1024;
/** Wait before trying to open a document again. */
const FIRST_REOPEN_MS = 1000;
const REOPEN_MS = 3000;
/** Typing saves several times per second. Refresh other views less often. */
const SAVED_NOTICE_MS = 1000;

export const initialDocumentView: DocumentView = {
  editable: false,
  persisted: false,
  status: "connecting",
};

const registries = new WeakMap<EditorWrites, Registry>();

function registryFor(writes: EditorWrites) {
  let registry = registries.get(writes);
  if (!registry) {
    registry = {
      local:
        writes.owner && typeof window !== "undefined"
          ? openLocalEdits(writes.owner)
          : undefined,
      recent: new Map(),
      sessions: new Map(),
    };
    registries.set(writes, registry);
  }
  return registry;
}

/** Decide whether trying again can help. */
function classifyError(error: unknown) {
  switch (errorCode(error)) {
    case "PRECONDITION_FAILED":
      return "reload";
    case "BAD_REQUEST":
    case "CONFLICT":
    case "FORBIDDEN":
    case "NOT_FOUND":
    case "PAYLOAD_TOO_LARGE":
    case "UNAUTHORIZED":
      return "blocked";
    default:
      return "retry";
  }
}

function describeError(error: unknown) {
  if (errorCode(error) === "NOT_FOUND")
    return "This document is no longer available.";
  return error instanceof Error
    ? error.message
    : "The server could not accept this edit.";
}

/**
 * Get the live session for a source, starting one if needed.
 *
 * Views that show the same source share a session. It ends when nothing shows
 * it and all edits are saved, so leaving a page never drops its last edits.
 *
 * @param options.onSaved - The saved document changed, here or elsewhere.
 *   Called at most once per second while someone types.
 */
export function documentSession(options: {
  api: Client;
  initial?: SavedDocument;
  source: DocumentSource;
  writes: EditorWrites;
  onSaved(): void;
}): DocumentSession {
  const { sessions } = registryFor(options.writes);
  const { id } = options.source;
  const open = sessions.get(id);
  if (open) return open;
  const session = createDocumentSession(options, () => {
    if (sessions.get(id) === session) sessions.delete(id);
  });
  sessions.set(id, session);
  return session;
}

/**
 * Connect one source to the editor, the server and the rest of the app.
 *
 * `openCollaborationSession` merges and saves edits once the document is known.
 * This adds what surrounds it: finding the document, reusing a recent copy,
 * reporting save status, and starting over when the source gets another document.
 */
function createDocumentSession(
  {
    api,
    initial,
    onSaved,
    source,
    writes,
  }: Parameters<typeof documentSession>[0],
  onClosed: () => void,
) {
  const { local, recent } = registryFor(writes);
  const listeners = new Set<Listener>();
  let view = initialDocumentView;
  let session:
    | ReturnType<typeof openCollaborationSession<typeof journlDocument>>
    | undefined;
  /** Unsaved edits exist. */
  let busy = false;
  /** Why editing stopped. The header shows it. */
  let issue: string | undefined;
  /** The source now shows another document. Reopen once edits are saved. */
  let moved = false;
  let closed = false;
  /** Increases on every start, so results of an earlier one are ignored. */
  let attempt = 0;
  let failedOpens = 0;
  /** Keeps the current session's unsent writes on this device. */
  let keeper: LocalEditKeeper | undefined;
  let reopenTimeoutId: TimeoutId | undefined;
  let savedTimeoutId: TimeoutId | undefined;
  let connect: (() => () => void) | undefined;
  let disconnect: (() => void) | undefined;

  const kept = () => Boolean(keeper && local?.available);

  /**
   * Typing starts as soon as a document is shown, and continues while the
   * session catches up. Offline, it continues if this device keeps the edits.
   * If the server names another document, the edits are carried over to it.
   */
  function canEdit({ doc, status }: Omit<DocumentView, "editable">) {
    if (!doc) return false;
    return (
      status === "ready" ||
      status === "local" ||
      (status === "offline" && kept())
    );
  }

  function publish(change: Partial<Omit<DocumentView, "editable">>) {
    const merged = { ...view, ...change };
    const next = { ...merged, editable: canEdit(merged) };
    // Every keystroke gets here. Only render again if something is different.
    const shown: Record<string, unknown> = view;
    if (Object.entries(next).some(([key, value]) => value !== shown[key])) {
      view = next;
      for (const listener of listeners) listener.view(view);
    }
    writes.track({
      busy,
      discard,
      href: source.href,
      id: source.id,
      issue,
      kept: kept(),
      status: view.status,
    });
  }

  function announceSaved() {
    savedTimeoutId ??= setTimeout(() => {
      savedTimeoutId = undefined;
      onSaved();
    }, SAVED_NOTICE_MS);
  }

  /** Only listen to the stream while the document is on screen. */
  function updateConnection() {
    if (listeners.size) disconnect ??= connect?.();
    else {
      disconnect?.();
      disconnect = undefined;
    }
  }

  function stop() {
    attempt++;
    clearTimeout(reopenTimeoutId);
    session?.close();
    session = undefined;
    keeper = undefined;
  }

  function restart(opened?: OpenedDocument, carried?: Carried) {
    if (closed) return;
    // The edits move to the next document, so this one no longer keeps them.
    if (carried) keeper?.forget();
    stop();
    moved = false;
    busy = false;
    issue = undefined;
    failedOpens = 0;
    view = initialDocumentView;
    for (const listener of listeners) listener.view(view);
    void start({ carried, replacement: opened });
  }

  function closeIfUnused() {
    if (closed || listeners.size || busy) return;
    closed = true;
    remember();
    stop();
    if (savedTimeoutId) {
      clearTimeout(savedTimeoutId);
      onSaved();
    }
    writes.release(source.id);
    onClosed();
  }

  /** Drop unsaved edits, and show what is saved if the document is on screen. */
  function discard() {
    keeper?.forget();
    keeper = undefined;
    if (listeners.size) return restart();
    busy = false;
    publish({});
    closeIfUnused();
  }

  function remember() {
    const { doc, documentId, persisted, status } = view;
    if (!session || !doc || !documentId || moved) return;
    if (status !== "ready" && status !== "local" && status !== "connecting")
      return;
    const snapshot = doc.snapshot();
    if (snapshot.byteLength > MAX_RECENT_BYTES) return;
    recent.set(source.id, {
      documentId,
      persisted,
      saved: { revision: session.revision, snapshot },
    });
    const [oldest] = recent.keys();
    if (recent.size > MAX_RECENT_DOCUMENTS && oldest) recent.delete(oldest);
  }

  /** A new document for an empty place, shown before the server reserves it. */
  function proposal(): RecentDocument | undefined {
    if (!source.empty) return undefined;
    // Reuse a document that a closed tab typed in, so its edits come back.
    const documentId = local?.leftDocument(source.id) ?? createEditorId();
    return {
      documentId,
      persisted: false,
      saved: { revision: 0, snapshot: emptyDocumentState(documentId) },
    };
  }

  async function start({
    carried,
    feed,
    replacement,
  }: {
    carried?: Carried;
    feed?: SavedDocument;
    replacement?: OpenedDocument;
  } = {}) {
    const current = ++attempt;
    const isCurrent = () => !closed && current === attempt;

    // Usually loaded long before, so the recent copy still shows at once.
    if (local && !local.settled) {
      await local.ready;
      if (!isCurrent()) return;
    }
    const cached = recent.get(source.id);
    recent.delete(source.id);
    publish({});
    try {
      const recentCopy =
        recentDocument(cached, feed) ?? (replacement ? undefined : proposal());
      if (recentCopy) {
        run({
          documentId: recentCopy.documentId,
          initial: recentCopy.saved,
          isCurrent,
          persisted: recentCopy.persisted,
        });
        publish({ doc: session?.document, persisted: recentCopy.persisted });
        return;
      }
    } catch {
      // A damaged snapshot belongs to this date. Never replace it with a blank editor.
      issue =
        "This document could not be opened safely. Its saved content is unchanged.";
      publish({ status: "conflict" });
      return;
    }

    let opened: OpenedDocument;
    try {
      opened = replacement ?? (await source.open(api));
    } catch (error) {
      if (!isCurrent()) return;
      const failure = classifyError(error);
      if (failure !== "retry") {
        issue = describeError(error);
        publish({ status: failure === "reload" ? "reload" : "conflict" });
        return;
      }
      // One failure is often a page change or a brief network drop.
      if (failedOpens++) publish({ status: "offline" });
      reopenTimeoutId = setTimeout(
        () => void start(),
        failedOpens === 1 ? FIRST_REOPEN_MS : REOPEN_MS,
      );
      return;
    }
    if (!isCurrent()) return;
    failedOpens = 0;
    run({ carried, documentId: opened.documentId, isCurrent, opened });
    publish({ persisted: opened.persisted ?? true });
  }

  /**
   * Start merging and saving edits.
   *
   * @param options.initial - A recent copy to show until the first read.
   * @param options.opened - Saved state, if it was just read.
   */
  function run({
    carried,
    documentId,
    initial,
    isCurrent,
    opened,
    persisted,
  }: {
    carried?: Carried;
    documentId: string;
    initial?: SessionSnapshot;
    isCurrent: () => boolean;
    opened?: OpenedDocument;
    persisted?: boolean;
  }) {
    const input = { documentId, protocol: documentProtocol };
    // Restoring needs a saved state to add the writes to.
    const base: SessionSnapshot | undefined =
      initial ??
      (opened?.state
        ? { revision: opened.revision, snapshot: decodeUpdate(opened.state) }
        : undefined);
    keeper = local?.open(documentId, {
      adopt: Boolean(base),
      // Only a proposed document has to be found again by where it was typed.
      ...(persisted === false && { place: source.id }),
    });
    const pending = keeper?.restored ?? [];
    // Carried edits are added to the state just opened, so it is shown at once.
    const start: SessionStart | undefined =
      base && (pending.length || carried) ? { ...base, pending } : initial;
    // The restored writes are added to the state just opened. The first read
    // only has to confirm it.
    let firstRead =
      opened && start !== initial ? { ...opened, state: null } : opened;
    /** A cached document still has to check that the source shows it. */
    let verified = Boolean(opened);

    session = openCollaborationSession({
      async catchUp({ revision, vector }) {
        if (!verified) {
          const latest = await source.open(api, {
            documentId,
            persisted,
            revision,
          });
          verified = true;
          if (latest.documentId !== documentId) {
            // Nothing was sent yet. Take what was typed to the new document,
            // read when the switch happens so no keystroke is left behind.
            const typedOn = session?.document;
            queueMicrotask(() => {
              if (!isCurrent()) return;
              const typed = typedOn?.blocks();
              restart(
                latest,
                typed && initial
                  ? { base: blocksOf(initial.snapshot), local: typed }
                  : undefined,
              );
            });
            return { revision };
          }
          if (persisted === false && isCurrent()) keeper?.reserved();
          if (isCurrent()) publish({ persisted: latest.persisted ?? true });
          firstRead = latest;
        }
        if (firstRead) {
          const { guardedRevision, revision, state } = firstRead;
          firstRead = undefined;
          return {
            guardedRevision,
            revision,
            update: state === null ? undefined : decodeUpdate(state),
          };
        }
        const saved = await api.document.sync.query({
          ...input,
          revision,
          vector: vector && encodeUpdate(vector),
        });
        return {
          ...saved,
          update: saved.update ? decodeUpdate(saved.update) : undefined,
        };
      },
      classifyError,
      commit: ({ resumes, update, ...write }) =>
        api.document.commit.mutate({
          ...input,
          ...write,
          resumes: resumes && encodeUpdate(resumes),
          update: encodeUpdate(update),
        }),
      definition: journlDocument,
      initial: start,
      onBusy(next) {
        if (!isCurrent()) return;
        busy = next;
        publish({});
        // The session reports this while it is still starting or finishing.
        queueMicrotask(() => {
          if (!isCurrent() || busy) return;
          if (moved) restart();
          else closeIfUnused();
        });
      },
      onDocument(doc) {
        if (isCurrent() && view.doc !== doc) publish({ doc });
      },
      ...(keeper && {
        onPending(writes) {
          if (isCurrent()) keeper?.keep(writes);
        },
      }),
      onError(error) {
        if (!isCurrent()) return;
        // Nothing to lose, so look again for what the source shows now.
        if (!busy && errorCode(error) === "NOT_FOUND")
          queueMicrotask(() => isCurrent() && restart());
        else {
          issue = describeError(error);
          publish({});
        }
      },
      onRevision(next, previous) {
        if (!isCurrent() || previous < 0) return;
        if (next > 0 && !view.persisted) publish({ persisted: true });
        announceSaved();
      },
      onStatus(status) {
        if (!isCurrent() || view.status === status) return;
        if (status === "ready") issue = undefined;
        publish({ status });
      },
      subscribe(events) {
        connect = () =>
          subscribeToDocumentEvents(documentId, {
            connection: events.connection,
            event(event) {
              if (event.type === "revision") {
                events.revision({
                  ...event,
                  update: event.update ? decodeUpdate(event.update) : undefined,
                });
                return;
              }
              if (event.type === "moved") {
                moved = true;
                if (!busy) restart();
                return;
              }
              for (const listener of listeners) listener.event?.(event);
            },
          });
        updateConnection();
        return () => {
          connect = undefined;
          disconnect?.();
          disconnect = undefined;
        };
      },
    });
    if (carried) {
      const operations = rebaseOnto({
        ...carried,
        definition: journlDocument,
        target: session.document.blocks(),
      });
      // Typed like any other edit, so it is kept and sent after the first read.
      if (operations.length) session.document.edit(operations);
    }

    publish({
      documentId,
      writer: {
        documentId,
        async prepare() {
          if ((await session?.flush()) === undefined)
            throw new Error(
              "Wait for your edits to save before asking the agent to write.",
            );
        },
      },
    });
  }

  void start({ feed: initial });
  return {
    /**
     * Save everything typed so far.
     *
     * @throws If that is not possible right now.
     */
    async flush() {
      if ((await session?.flush()) === undefined)
        throw new Error("Wait for your edits to finish saving.");
    },
    /** Show this document. Returns a function that stops showing it. */
    listen(listener: Listener) {
      listeners.add(listener);
      updateConnection();
      listener.view(view);
      return () => {
        listeners.delete(listener);
        updateConnection();
        if (!listeners.size && busy) void session?.flush();
        closeIfUnused();
      };
    },
  };
}
