import {
  openCollaborationSession,
  type SessionDraft,
  type SessionStatus,
} from "@acme/better-editor/collaboration/session";
import type { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { createEditorId } from "@acme/better-editor/engine/id";
import {
  applyDocumentOperations,
  documentRows,
  parseBlock,
} from "@acme/document";
import type { DocumentWriter } from "~/ai/client/document-edit-session";
import type { DocumentEvent } from "~/documents/events";
import type { MergeOutcome } from "~/documents/merge-blocks";
import { documentProtocol } from "~/documents/protocol";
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
  /** Stable and unique per place. Also names the unsaved draft. */
  id: string;
  /** Where the save indicator links to when a save needs attention. */
  href: string;
  /** Find the document and return its saved state. */
  open(api: Client): Promise<OpenedDocument>;
};

/** What the UI shows for a document. */
export type DocumentView = {
  status: SessionStatus;
  /** Why editing stopped, or a warning about unsaved edits. */
  issue?: string;
  /** The shared document to mount. Absent until it has loaded. */
  doc?: ReturnType<typeof createCollaborativeDocument>;
  documentId?: string;
  /** Whether the document exists for the rest of the app, such as in lists. */
  persisted: boolean;
  /** Unsaved edits are stuck, and discarding them is the way forward. */
  canDiscard: boolean;
  /** Lets an agent save to this document. */
  writer?: DocumentWriter;
};

type Listener = {
  view(view: DocumentView): void;
  /** Document events other than edits, which the session already applies. */
  event?(event: DocumentEvent): void;
  /** An edit was saved, but not exactly as it was made. */
  merged?(outcome: MergeOutcome): void;
};

export type DocumentSession = ReturnType<typeof createDocumentSession>;

/** The last saved state of a document that is no longer on screen. */
type RecentDocument = {
  documentId: string;
  persisted: boolean;
  draft: Pick<SessionDraft, "snapshot" | "revision">;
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
  canDiscard: false,
  persisted: false,
  status: "connecting",
};

const STORAGE_WARNING = "Keep this tab open until your edits save.";

const registries = new WeakMap<EditorWrites, Registry>();

function registryFor(writes: EditorWrites) {
  let registry = registries.get(writes);
  if (!registry) {
    registry = { recent: new Map(), sessions: new Map() };
    registries.set(writes, registry);
  }
  return registry;
}

function errorCode(error: unknown) {
  return (error as { data?: { code?: string } } | undefined)?.data?.code;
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

/** Unsaved edits survive a reload in this tab's session storage. */
function createDraftStorage(key: string) {
  return {
    /** @throws If storage is unavailable. */
    clear: () => sessionStorage.removeItem(key),
    read() {
      try {
        return sessionStorage.getItem(key);
      } catch {
        // The edits still live in the open session.
        return null;
      }
    },
    /** @throws If storage is unavailable or full. */
    write(documentId: string, draft: SessionDraft) {
      sessionStorage.setItem(
        key,
        JSON.stringify({ ...draft, documentId }, (_key, value) =>
          value instanceof Uint8Array ? { bytes: encodeUpdate(value) } : value,
        ),
      );
    },
  };
}

/** @throws If the stored text is not a draft. */
function parseDraft(raw: string): SessionDraft & { documentId: string } {
  const draft = JSON.parse(raw, (_key, value) =>
    typeof value?.bytes === "string" ? decodeUpdate(value.bytes) : value,
  );
  if (
    typeof draft?.documentId !== "string" ||
    !(draft.snapshot instanceof Uint8Array) ||
    !Number.isInteger(draft.revision)
  )
    throw new Error("Invalid draft");
  return draft;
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
 * This adds what surrounds it: finding the document, restoring unsaved edits,
 * reporting save status, and starting over when the source gets another document.
 */
function createDocumentSession(
  { api, onSaved, source, writes }: Parameters<typeof documentSession>[0],
  onClosed: () => void,
) {
  const { recent } = registryFor(writes);
  const storage = createDraftStorage(
    `journl:document:${writes.owner}:${source.id}`,
  );
  const listeners = new Set<Listener>();
  let view = initialDocumentView;
  let session: ReturnType<typeof openCollaborationSession> | undefined;
  /** Unsaved edits exist. */
  let busy = false;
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
    next.canDiscard = next.status === "conflict" && busy;
    // Every keystroke gets here. Only render again if something is different.
    const keys = Object.keys(next) as (keyof DocumentView)[];
    if (keys.some((key) => next[key] !== view[key])) {
      view = next;
      for (const listener of listeners) listener.view(view);
    }
    writes.track({
      busy,
      href: source.href,
      id: source.id,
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

  function remember() {
    const { doc, documentId, persisted, status } = view;
    if (!session || !doc || !documentId || moved) return;
    if (status !== "ready" && status !== "connecting") return;
    const snapshot = doc.snapshot();
    if (snapshot.byteLength > MAX_RECENT_BYTES) return;
    recent.set(source.id, {
      documentId,
      draft: { revision: session.revision, snapshot },
      persisted,
    });
    const [oldest] = recent.keys();
    if (recent.size > MAX_RECENT_DOCUMENTS && oldest) recent.delete(oldest);
  }

  async function start() {
    const current = ++attempt;
    const isCurrent = () => !closed && current === attempt;

    const unsaved = storage.read();
    busy = unsaved !== null;
    const cached = busy ? undefined : recent.get(source.id);
    recent.delete(source.id);
    publish({});
    if (cached) {
      // Show it read-only now. The first read below confirms that it is current.
      run({ documentId: cached.documentId, draft: cached.draft, isCurrent });
      publish({ doc: session?.document, persisted: cached.persisted });
      return;
    }

    let opened: OpenedDocument;
    try {
      opened = await source.open(api);
    } catch (error) {
      if (!isCurrent()) return;
      const failure = classifyError(error);
      if (failure !== "retry") {
        publish({
          issue: describeError(error),
          status: failure === "reload" ? "reload" : "conflict",
        });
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

    let draft: SessionDraft | undefined;
    try {
      if (unsaved !== null) {
        const { documentId, ...stored } = parseDraft(unsaved);
        if (documentId !== opened.documentId) {
          publish({
            issue: "The unsaved edits in this tab belong to another document.",
            status: "conflict",
          });
          return;
        }
        draft = stored;
      }
      run({ documentId: opened.documentId, draft, isCurrent, opened });
      publish({ persisted: opened.persisted ?? true });
    } catch {
      publish({
        issue: "This editor could not open the unsaved edits.",
        status: "conflict",
      });
    }
  }

  /**
   * Start merging and saving edits.
   *
   * @param options.draft - Local state to begin with, with or without unsaved edits.
   * @param options.opened - Saved state, if it was just read.
   */
  function run({
    documentId,
    draft,
    isCurrent,
    opened,
  }: {
    documentId: string;
    draft?: SessionDraft;
    isCurrent: () => boolean;
    opened?: OpenedDocument;
  }) {
    const input = { documentId, protocol: documentProtocol };
    // A draft may save its edits before the first read, so the state opened
    // before that would already be old.
    let firstRead = draft ? undefined : opened;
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
      async commit({ resumes, update, ...write }) {
        const receipt = await api.document.commit.mutate({
          ...input,
          ...write,
          resumes: resumes && {
            id: resumes.id,
            update: encodeUpdate(resumes.update),
          },
          update: encodeUpdate(update),
        });
        const { copied = [], kept = [] } = receipt;
        if (isCurrent() && (copied.length || kept.length))
          for (const listener of listeners) listener.merged?.({ copied, kept });
        return receipt;
      },
      draft,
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
        else publish({ issue: describeError(error) });
      },
      onRevision(next, previous) {
        if (!isCurrent() || previous < 0) return;
        if (next > 0 && !view.persisted) publish({ persisted: true });
        announceSaved();
      },
      onStatus(status) {
        if (!isCurrent() || view.status === status) return;
        publish(status === "ready" ? { issue: undefined, status } : { status });
      },
      saveDraft(value) {
        try {
          if (value) storage.write(documentId, value);
          else storage.clear();
        } catch {
          if (value && isCurrent()) publish({ issue: STORAGE_WARNING });
        }
        if (!value && view.issue === STORAGE_WARNING && isCurrent())
          publish({ issue: undefined });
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
    /** Drop unsaved edits and open the saved document. */
    discard() {
      stop();
      try {
        storage.clear();
      } catch {
        publish({ issue: "This browser could not clear the unsaved edits." });
        return;
      }
      restart();
    },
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
    /**
     * Remove blocks by ID, skipping those that are already gone. Can be undone.
     *
     * @throws If the document cannot be edited right now.
     */
    async remove(ids: readonly string[]) {
      await this.flush();
      const { doc, status } = view;
      if (!doc || status !== "ready")
        throw new Error("This document cannot be edited right now.");
      const blocks = doc.blocks();
      const present = new Set(documentRows(blocks).blocks.map(({ id }) => id));
      const removals = ids
        .filter((id) => present.has(id))
        .map((id) => ({ id, type: "remove" as const }));
      if (!removals.length) return;
      const left = applyDocumentOperations(blocks, removals);
      doc.edit([
        ...removals,
        // An editor always needs one block to type in.
        ...(left.length
          ? []
          : [
              {
                afterId: null,
                block: parseBlock({ id: createEditorId(), type: "paragraph" }),
                parentId: null,
                type: "insert" as const,
              },
            ]),
      ]);
    },
  };
}
