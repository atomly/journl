import {
  openCollaborationSession,
  type SessionSnapshot,
  type SessionStatus,
} from "@acme/better-editor/collaboration/session";
import type { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import type { DocumentWriter } from "~/ai/client/document-edit-session";
import type { DocumentEvent } from "~/documents/events";
import { documentProtocol } from "~/documents/protocol";
import { errorCode } from "~/trpc/error-code";
import type { useTRPCClient } from "~/trpc/react";
import {
  decodeUpdate,
  encodeUpdate,
  subscribeToDocumentEvents,
} from "./document-events";
import type { EditorWrites } from "./editor-writes";

type Client = ReturnType<typeof useTRPCClient>;
type TimeoutId = ReturnType<typeof setTimeout>;

/** Saved document returned when a place in the app is opened for editing. */
type OpenedDocument = {
  documentId: string;
  guardedRevision: number;
  revision: number;
  state: string;
  /** False for a journal date that has no entry yet. */
  persisted?: boolean;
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
  /** Find the document and return its saved state. */
  open(api: Client): Promise<OpenedDocument>;
};

/** What the UI shows for a document. */
export type DocumentView = {
  status: SessionStatus;
  /** The shared document to mount. Absent until it has loaded. */
  doc?: ReturnType<typeof createCollaborativeDocument>;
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

/** Sessions and recent documents of one signed-in user, by source ID. */
type Registry = {
  sessions: Map<string, DocumentSession>;
  recent: Map<string, RecentDocument>;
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
  persisted: false,
  status: "connecting",
};

const registries = new WeakMap<EditorWrites, Registry>();

function registryFor(writes: EditorWrites) {
  let registry = registries.get(writes);
  if (!registry) {
    registry = { recent: new Map(), sessions: new Map() };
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
      return "blocked";
    // Signing in again is enough. `SessionGuard` asks for that, then resumes.
    case "UNAUTHORIZED":
      return "pause";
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
  { api, onSaved, source, writes }: Parameters<typeof documentSession>[0],
  onClosed: () => void,
) {
  const { recent } = registryFor(writes);
  const listeners = new Set<Listener>();
  let view = initialDocumentView;
  let session: ReturnType<typeof openCollaborationSession> | undefined;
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
  let reopenTimeoutId: TimeoutId | undefined;
  let savedTimeoutId: TimeoutId | undefined;
  let connect: (() => () => void) | undefined;
  let disconnect: (() => void) | undefined;

  function publish(change: Partial<DocumentView>) {
    const next = { ...view, ...change };
    // Every keystroke gets here. Only render again if something is different.
    const keys = Object.keys(next) as (keyof DocumentView)[];
    if (keys.some((key) => next[key] !== view[key])) {
      view = next;
      for (const listener of listeners) listener.view(view);
    }
    writes.track({
      busy,
      discard,
      href: source.href,
      id: source.id,
      issue,
      resume,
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
  }

  function restart() {
    if (closed) return;
    stop();
    moved = false;
    busy = false;
    issue = undefined;
    failedOpens = 0;
    view = initialDocumentView;
    for (const listener of listeners) listener.view(view);
    void start();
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
    if (listeners.size) return restart();
    busy = false;
    publish({});
    closeIfUnused();
  }

  /** Continue after the user signed in again. */
  function resume() {
    if (closed || view.status !== "paused") return;
    if (session) return session.resume();
    publish({ status: "connecting" });
    void start();
  }

  function remember() {
    const { doc, documentId, persisted, status } = view;
    if (!session || !doc || !documentId || moved) return;
    if (status !== "ready" && status !== "connecting") return;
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

  async function start() {
    const current = ++attempt;
    const isCurrent = () => !closed && current === attempt;

    const cached = recent.get(source.id);
    recent.delete(source.id);
    publish({});
    if (cached) {
      // Show it read-only now. The first read below confirms that it is current.
      run({ documentId: cached.documentId, initial: cached.saved, isCurrent });
      publish({ doc: session?.document, persisted: cached.persisted });
      return;
    }

    let opened: OpenedDocument;
    try {
      opened = await source.open(api);
    } catch (error) {
      if (!isCurrent()) return;
      const failure = classifyError(error);
      if (failure === "pause") return publish({ status: "paused" });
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
    run({ documentId: opened.documentId, isCurrent, opened });
    publish({ persisted: opened.persisted ?? true });
  }

  /**
   * Start merging and saving edits.
   *
   * @param options.initial - A recent copy to show until the first read.
   * @param options.opened - Saved state, if it was just read.
   */
  function run({
    documentId,
    initial,
    isCurrent,
    opened,
  }: {
    documentId: string;
    initial?: SessionSnapshot;
    isCurrent: () => boolean;
    opened?: OpenedDocument;
  }) {
    const input = { documentId, protocol: documentProtocol };
    let firstRead = opened;
    /** A cached document still has to check that the source shows it. */
    let verified = Boolean(opened);

    session = openCollaborationSession({
      async catchUp({ revision, vector }) {
        if (!verified) {
          const latest = await source.open(api);
          verified = true;
          if (latest.documentId !== documentId) {
            queueMicrotask(() => isCurrent() && restart());
            return { revision };
          }
          if (isCurrent()) publish({ persisted: latest.persisted ?? true });
          firstRead = latest;
        }
        if (firstRead) {
          const { guardedRevision, revision, state } = firstRead;
          firstRead = undefined;
          return { guardedRevision, revision, update: decodeUpdate(state) };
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
      initial,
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

  void start();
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
