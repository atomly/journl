"use client";

import {
  openCollaborationSession,
  type SessionDraft,
  type SessionEvents,
  type SessionStatus,
} from "@acme/better-editor/collaboration/session";
import type { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { CollaborativeEditSession } from "~/ai/client/document-edit-session";
import {
  decodeUpdate,
  encodeUpdate,
  subscribeCollaborationEvents,
} from "~/components/editor/collaboration-events";
import { collaborationProtocol } from "~/components/editor/collaboration-protocol";
import type { DraftActivity } from "~/components/editor/draft-activity";
import { useDraftSession } from "~/components/editor/draft-sessions-provider";
import { invalidateDocumentReferences } from "~/components/references/invalidate-document-references";
import type { JournalListEntry } from "~/trpc";
import { useTRPC, useTRPCClient } from "~/trpc/react";

type Client = ReturnType<typeof useTRPCClient>;
type View = {
  writer?: CollaborativeEditSession;
  doc?: ReturnType<typeof createCollaborativeDocument>;
  updatedAt: string | null;
  status: SessionStatus;
  issue?: string;
};
const initial: View = { status: "connecting", updatedAt: null };
type Session = ReturnType<typeof openCollaborationSession>;
type JournalHandle = ReturnType<typeof attach>;
const sessions = new Map<string, JournalHandle>();

function attach(
  api: Client,
  date: string,
  key: string,
  activity: DraftActivity | undefined,
  saved: () => void,
  release: () => void,
) {
  let state = initial;
  let documentId: string | undefined;
  let session: Session | undefined;
  let busy = false;
  let closed = false;
  let timer: ReturnType<typeof setTimeout>;
  let revisionTime = -1;
  let subscribeStream: (() => () => void) | undefined;
  let disconnect: (() => void) | undefined;

  let rawDraft: string | null = null;
  function resumeStream() {
    if (listeners.size && !disconnect) disconnect = subscribeStream?.();
  }
  const listeners = new Set<(view: View) => void>();
  function publish(change: Partial<View>) {
    state = { ...state, ...change };
    for (const listener of listeners) listener(state);
  }
  function track() {
    activity?.trackShared({
      busy,
      href: `/journal/${date}`,
      id: key,
      status: state.status,
      title: date,
    });
  }
  function closeIfIdle() {
    if (closed || listeners.size || busy) return;
    closed = true;
    clearTimeout(timer);
    session?.close();
    activity?.releaseShared(key);
    release();
  }
  function timestamp(revision: number, updatedAt: string | null) {
    if (revision < revisionTime) return;
    revisionTime = revision;
    if (updatedAt !== state.updatedAt) publish({ updatedAt });
  }
  async function start() {
    try {
      const {
        documentId: id,
        sessionId,
        snapshot,
      } = await api.journalCollaboration.open.mutate({ date });
      if (closed) return;
      documentId = id;
      const input = { date, sessionId };

      let raw: string | null = null;
      try {
        raw = sessionStorage.getItem(key);
      } catch {
        /* Keep drafts in the live session when storage is unavailable. */
      }
      rawDraft = raw;
      let draft: SessionDraft | undefined;
      if (raw) {
        try {
          const stored = JSON.parse(raw, (_key, value) =>
            value &&
            typeof value === "object" &&
            typeof value.bytes === "string"
              ? decodeUpdate(value.bytes)
              : value,
          );
          if (
            stored.sessionId !== sessionId ||
            !(stored.snapshot instanceof Uint8Array) ||
            !Number.isInteger(stored.revision)
          )
            throw new Error();
          draft = stored;
        } catch {
          publish({
            issue:
              "Download the previous draft before opening the saved entry.",
            status: "conflict",
          });
          track();
          return;
        }
      }
      // A restored draft may write before the first read. It must catch up
      // against the post-commit revision, not the state returned by open.
      let baseline = draft || document.hidden ? undefined : snapshot;
      session = openCollaborationSession({
        async catchUp({ revision, vector }) {
          const saved =
            baseline ??
            (await api.journalCollaboration.sync.query({
              ...input,
              revision,
              vector: vector && encodeUpdate(vector),
            }));
          baseline = undefined;
          timestamp(saved.revision, saved.updatedAt);
          return {
            guardedRevision: saved.agentRevision,
            revision: saved.revision,
            update: saved.update ? decodeUpdate(saved.update) : undefined,
          };
        },
        classifyError(error) {
          const code = (error as { data?: { code?: string } })?.data?.code;
          return code &&
            [
              "NOT_FOUND",
              "BAD_REQUEST",
              "CONFLICT",
              "FORBIDDEN",
              "UNAUTHORIZED",
              "PAYLOAD_TOO_LARGE",
            ].includes(code)
            ? "blocked"
            : "retry";
        },
        async commit(write) {
          if (write.kind !== "update")
            throw new Error("Unknown journal command");
          const saved = await api.journalCollaboration.commit.mutate({
            ...input,
            base: write.base,
            id: write.id,
            update: encodeUpdate(write.update),
          });
          timestamp(saved.revision, saved.updatedAt);
          return saved;
        },
        draft,
        onBusy(next) {
          busy = next;
          track();
          queueMicrotask(closeIfIdle);
        },
        onDocument(doc) {
          if (state.doc !== doc) publish({ doc });
        },
        onError(error) {
          if (
            !busy &&
            (error as { data?: { code?: string } })?.data?.code === "NOT_FOUND"
          ) {
            setTimeout(() => {
              if (closed) return;
              session?.close();
              session = undefined;
              revisionTime = -1;
              publish({
                ...initial,
                doc: undefined,
                issue: undefined,
                writer: undefined,
              });
              void start();
            }, 0);
            return;
          }
          publish({
            issue:
              error instanceof Error
                ? error.message
                : "Could not save this entry.",
          });
        },
        onRevision(next, previous) {
          if (previous >= 0) saved();
          // An inline stream update can be the first save by another tab.
          if (previous >= 0 && next > 0 && !state.updatedAt)
            queueMicrotask(() => session?.refresh());
        },
        onStatus(status) {
          if (state.status !== status)
            publish(
              status === "ready" ? { issue: undefined, status } : { status },
            );
          track();
        },
        saveDraft(value) {
          try {
            if (value)
              sessionStorage.setItem(
                key,
                JSON.stringify({ ...value, sessionId }, (_key, item) =>
                  item instanceof Uint8Array
                    ? { bytes: encodeUpdate(item) }
                    : item,
                ),
              );
            else sessionStorage.removeItem(key);
          } catch {
            publish({
              issue:
                "Browser storage is unavailable. Keep this tab open until your edits save.",
            });
          }
        },
        subscribe(events: SessionEvents) {
          subscribeStream = () =>
            subscribeCollaborationEvents(`journal:${sessionId}`, events);
          resumeStream();
          return () => {
            disconnect?.();
            disconnect = undefined;
            subscribeStream = undefined;
          };
        },
      });
      publish({
        writer: {
          committed: () => session?.refresh(),
          async prepare() {
            const revision = await session?.flush();
            if (revision === undefined)
              throw new Error("Wait for this entry to finish saving.");
            return revision;
          },
          protocol: collaborationProtocol,
          recover: (id) =>
            api.journalCollaboration.agentResult.query({ ...input, id }),
          sessionId,
        },
      });
    } catch (error) {
      if (closed) return;
      if (rawDraft) {
        publish({
          issue: "The saved draft could not be opened.",
          status: "conflict",
        });
        return;
      }
      publish({
        issue:
          error instanceof Error ? error.message : "Could not open this entry.",
        status: "offline",
      });
      timer = setTimeout(() => void start(), 3000);
    }
  }
  void start();
  return {
    get documentId() {
      return documentId;
    },
    async flush() {
      if ((await session?.flush()) === undefined || !state.updatedAt)
        throw new Error("Wait for this entry to finish saving.");
      return state.updatedAt;
    },
    listen(listener: (state: View) => void) {
      listeners.add(listener);
      resumeStream();
      listener(state);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          disconnect?.();
          disconnect = undefined;
        }
        if (!listeners.size && busy) void session?.flush();
        closeIfIdle();
      };
    },
    recover() {
      if (!state.doc && !rawDraft) return;
      const url = URL.createObjectURL(
        new Blob(
          [
            state.doc
              ? JSON.stringify(state.doc.blocks(), null, 2)
              : (rawDraft ?? ""),
          ],
          { type: "application/json" },
        ),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `journal-${date}-draft.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      session?.close();
      session = undefined;
      try {
        sessionStorage.removeItem(key);
      } catch {
        return;
      }
      busy = false;
      revisionTime = -1;
      publish({
        ...initial,
        doc: undefined,
        issue: undefined,
        writer: undefined,
      });
      void start();
    },
  };
}

export function useJournalSession(
  date: string,
  onCreate: ((entry: JournalListEntry) => void) | undefined,
) {
  const api = useTRPCClient();
  const trpc = useTRPC();
  const cache = useQueryClient();
  const scope = useDraftSession();
  const key = `journl:journal:${scope?.owner ?? ""}:${date}`;
  const [view, setView] = useState(initial);
  const handle = useRef<JournalHandle>(undefined);
  const created = useRef(onCreate);
  created.current = onCreate;
  useEffect(() => {
    if (!scope) return;
    let session = sessions.get(key);
    if (!session) {
      session = attach(
        api,
        date,
        key,
        scope.activity,
        () => {
          invalidateDocumentReferences(cache, trpc);
          for (const queryKey of [
            trpc.journal.getByDate.queryKey({ date }),
            trpc.journal.getEntries.infiniteQueryKey(),
            trpc.journal.getTimeline.infiniteQueryKey(),
          ])
            void cache.invalidateQueries({ queryKey, refetchType: "none" });
        },
        () => sessions.delete(key),
      );
      sessions.set(key, session);
    }
    handle.current = session;
    return session.listen(setView);
  }, [api, cache, date, key, scope, trpc]);
  const persisted = Boolean(view.updatedAt);
  useEffect(() => {
    if (!persisted || !created.current) return;
    let active = true;
    void cache
      .fetchQuery({
        ...trpc.journal.getByDate.queryOptions({ date }),
        staleTime: 0,
      })
      .then((entry) => {
        if (active) created.current?.(entry);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cache, date, persisted, trpc]);
  return {
    ...view,
    documentId: view.updatedAt ? handle.current?.documentId : null,
    flush: async () => {
      if (!handle.current)
        throw new Error("Wait for this entry to finish loading.");
      return handle.current.flush();
    },
    recover: () => handle.current?.recover(),
  };
}
