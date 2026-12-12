"use client";

import {
  openCollaborationSession,
  type SessionDraft,
  type SessionEvents,
  type SessionStatus,
  type SessionWrite,
} from "@acme/better-editor/collaboration/session";
import type { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { createEditorId } from "@acme/better-editor/engine/id";
import type { Page } from "@acme/db/schema";
import { useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CollaborativeEditSession } from "~/ai/client/document-edit-session";
import {
  decodeUpdate as decode,
  encodeUpdate as encode,
  subscribeCollaborationEvents,
} from "~/components/editor/collaboration-events";
import {
  collaborationProtocol,
  scriptedAgentRewrite,
} from "~/components/editor/collaboration-protocol";
import { useDraftActivity } from "~/components/editor/draft-activity-provider";
import { usePageTitleDraft } from "~/components/editor/page-drafts-provider";
import { invalidateDocumentReferences } from "~/components/references/invalidate-document-references";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useTRPC, useTRPCClient } from "~/trpc/react";

export type SharedDocument = ReturnType<typeof createCollaborativeDocument>;

const protocol = collaborationProtocol;

type Commit = {
  id: string;
  action:
    | { kind: "human"; base: number; update: string }
    | { kind: "agent"; target: string; expected: string }
    | { kind: "undo"; commitId: string };
};

function errorCode(error: unknown) {
  if (typeof error !== "object" || !error || !("data" in error))
    return undefined;
  return (error.data as { code?: string } | undefined)?.code;
}

type Command = Exclude<Commit["action"], { kind: "human" }>;
function toCommit(write: SessionWrite<Command>): Commit {
  return {
    action:
      write.kind === "update"
        ? { base: write.base, kind: "human", update: encode(write.update) }
        : write.command,
    id: write.id,
  };
}
function fromCommit({ id, action }: Commit): SessionWrite<Command> {
  return action.kind === "human"
    ? { base: action.base, id, kind: "update", update: decode(action.update) }
    : { command: action, id, kind: "command" };
}

const drainingSessions = new Map<string, () => void>();
const retainedDrafts = new Map<string, string>();
type AgentRuns = { pending?: string; committed?: string };
const retainedRuns = new Map<string, AgentRuns>();

export function useCollaborativePage({ page }: { page: Page }) {
  const pageId = page.id;
  const title = page.title;
  const { setView } = useJournlAgent();
  const api = useTRPCClient().pageCollaboration;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const enabled = useRef<boolean | Promise<void>>(page.collaboration_enabled);
  const titleDraft = usePageTitleDraft(page, {
    blocks: undefined,
    documentId: page.document_id,
    title,
    updatedAt: page.updated_at,
  });
  useEffect(
    () => () => {
      void titleDraft.flush();
    },
    [titleDraft],
  );
  const [acceptedRevision, setAcceptedRevision] = useState<number>();
  useEffect(() => {
    if (acceptedRevision === undefined) return;
    invalidateDocumentReferences(queryClient, trpc);
  }, [acceptedRevision, queryClient, trpc]);
  const [shared, setShared] = useState<SharedDocument>();
  const [status, setStatus] = useState<SessionStatus>("connecting");
  const [notice, setNotice] = useState("");
  const [unreadableDraft, setUnreadableDraft] = useState<string>();
  const [proposal, setProposal] = useState<string>();
  const [lastAgent, setLastAgent] = useState<string>();
  const [busy, setBusy] = useState(false);
  const activity = useDraftActivity();
  useEffect(() => {
    if (!activity) return;
    activity.trackShared({
      busy,
      href: `/pages/${pageId}`,
      id: pageId,
      status,
      title,
    });
    return () => activity.releaseShared(pageId);
  }, [activity, busy, pageId, status, title]);
  const [generation, restart] = useState(0);
  const controls = useRef<{
    runAgent: (undo?: string) => void;
    download: () => boolean;
    discardDownloadedDraft: () => void;
    prepareWriter: () => Promise<number>;
    refresh: () => void;
  } | null>(null);
  const readTitle = () => titleDraft.getSnapshot().title ?? title;
  const draftTitle = useSyncExternalStore(
    titleDraft.subscribe,
    readTitle,
    readTitle,
  );
  useEffect(() => () => setView({ name: "other" }), [setView]);
  useEffect(() => {
    setView({ id: pageId, name: "page", title: draftTitle });
  }, [pageId, setView, draftTitle]);

  const writer = useMemo(() => {
    const key = `journl-collaboration-run:${pageId}`;
    const get = (): AgentRuns => {
      const retained = retainedRuns.get(key);
      if (retained) return retained;
      try {
        const saved = sessionStorage.getItem(key);
        const value = saved ? JSON.parse(saved) : null;
        if (typeof value?.id === "string") {
          if (value.committed === true) return { committed: value.id };
          if (value.committed === false) return { pending: value.id };
        }
        return {
          committed:
            typeof value?.committed === "string" ? value.committed : undefined,
          pending:
            typeof value?.pending === "string" ? value.pending : undefined,
        };
      } catch {
        return {};
      }
    };
    const keep = (run: AgentRuns) => {
      retainedRuns.set(key, run);
      try {
        sessionStorage.setItem(key, JSON.stringify(run));
      } catch {
        /* The run still lives in this tab. */
      }
    };
    const clear = () => keep({ pending: get().pending });
    const session: CollaborativeEditSession = {
      committed(runId, receipt) {
        const previous = get();
        if (previous.pending !== runId) return;
        const committed = receipt.changed ? runId : previous.committed;
        keep({ committed });
        setLastAgent(committed);
        controls.current?.refresh();
      },
      async prepare(runId) {
        const control = controls.current;
        if (!control) throw new Error("Wait for the page to finish syncing.");
        const revision = await control.prepareWriter();
        keep({ ...get(), pending: runId });
        return revision;
      },
      protocol,
      recover: (runId) =>
        api.agentResult.query({ id: runId, pageId, protocol }),
    };
    return { clear, get, keep, session };
  }, [api, pageId]);
  const storageKey = `journl-collaboration-draft:${pageId}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: Reopening starts a new session with the saved document.
  useEffect(() => {
    const input = { pageId, protocol };
    drainingSessions.get(storageKey)?.();
    drainingSessions.delete(storageKey);
    let events: SessionEvents | undefined;
    let unsubscribe: (() => void) | undefined;
    let pendingWrite = false;
    let currentStatus: SessionStatus = "connecting";
    let raw = retainedDrafts.get(storageKey);
    let recovered:
      | {
          pending?: Commit;
          buffered?: { base: number; update: string };
          snapshot: string;
          revision: number;
        }
      | undefined;
    let disposed = false;
    let discarded = false;
    let session: ReturnType<typeof openCollaborationSession<Command>>;
    try {
      if (!raw) {
        try {
          raw = sessionStorage.getItem(storageKey) ?? undefined;
        } catch {
          /* Storage can be unavailable. */
        }
      }
      recovered = raw ? JSON.parse(raw) : undefined;
      if (
        raw &&
        (typeof recovered?.snapshot !== "string" ||
          typeof recovered.revision !== "number")
      )
        throw new Error("Invalid shared draft");
      const draft: SessionDraft<Command> | undefined = recovered && {
        buffered: recovered.buffered && {
          ...recovered.buffered,
          update: decode(recovered.buffered.update),
        },
        pending: recovered.pending && fromCommit(recovered.pending),
        revision: recovered.revision,
        snapshot: decode(recovered.snapshot),
      };
      session = openCollaborationSession<Command>({
        async catchUp({ revision, vector }) {
          if (enabled.current !== true) {
            // Strict Mode can mount twice before the first enable completes.
            enabled.current ||= api.enable
              .mutate(input)
              .catch((error: unknown) => {
                enabled.current = false;
                throw error;
              });
            await enabled.current;
            enabled.current = true;
          }
          // The stream needs the row created by enable. Its first revision
          // covers any edits made while the initial sync is in flight.
          if (events)
            unsubscribe ??= subscribeCollaborationEvents(pageId, events);
          const result = await api.sync.query({
            ...input,
            revision,
            vector: vector && encode(vector),
          });
          return {
            guardedRevision: result.agentRevision,
            revision: result.revision,
            update: result.update ? decode(result.update) : undefined,
          };
        },
        classifyError(error) {
          switch (errorCode(error)) {
            case "CONFLICT":
              return "conflict";
            case "PRECONDITION_FAILED":
              return "reload";
            case "BAD_REQUEST":
            case "UNAUTHORIZED":
            case "NOT_FOUND":
            case "FORBIDDEN":
            case "PAYLOAD_TOO_LARGE":
              return "blocked";
            default:
              return "retry";
          }
        },
        commit: (write) => api.commit.mutate({ ...input, ...toCommit(write) }),
        draft,
        onBusy(next) {
          pendingWrite = next;
          if (!disposed) {
            setBusy(next);
            return;
          }
          activity?.trackShared({
            busy: next,
            href: `/pages/${pageId}`,
            id: pageId,
            status: currentStatus,
            title,
          });
          if (!next) {
            session.close();
            drainingSessions.delete(storageKey);
            activity?.releaseShared(pageId);
          }
        },
        onCommandAccepted(action, id) {
          if (action.kind === "agent") {
            writer.keep({ ...writer.get(), committed: id });
            setLastAgent(id);
          } else {
            writer.clear();
            setLastAgent(undefined);
          }
        },
        onCommandRejected(action, error) {
          setNotice(
            error instanceof Error ? error.message : "The paragraph changed.",
          );
          if (action.kind === "agent") setProposal(scriptedAgentRewrite);
        },
        onDocument: setShared,
        onError(error) {
          setNotice(
            error instanceof Error
              ? error.message
              : "The server could not accept this edit.",
          );
        },
        onRevision(next, previous) {
          if (previous >= 0) setAcceptedRevision(next);
          const run = writer.get();
          setLastAgent(run.committed);
          const pending = run.pending;
          if (pending)
            void writer.session
              .recover(pending)
              .then((receipt) => {
                if (!disposed && receipt && writer.get().pending === pending)
                  writer.session.committed(pending, receipt);
              })
              .catch(() => {});
        },
        onStatus(next) {
          currentStatus = next;
          if (disposed)
            activity?.trackShared({
              busy: pendingWrite,
              href: `/pages/${pageId}`,
              id: pageId,
              status: next,
              title,
            });
          else setStatus(next);
        },
        saveDraft(value) {
          if (discarded) return;
          try {
            if (!value) {
              retainedDrafts.delete(storageKey);
              sessionStorage.removeItem(storageKey);
              return;
            }
            const draft = JSON.stringify({
              buffered: value.buffered && {
                ...value.buffered,
                update: encode(value.buffered.update),
              },
              pending: value.pending && toCommit(value.pending),
              revision: value.revision,
              snapshot: encode(value.snapshot),
            });
            retainedDrafts.set(storageKey, draft);
            sessionStorage.setItem(storageKey, draft);
          } catch {
            setNotice(
              "Browser storage is unavailable. Download a copy before leaving.",
            );
          }
        },
        subscribe(listener) {
          events = listener;
          return () => {
            events = undefined;
            unsubscribe?.();
          };
        },
      });
    } catch {
      setStatus("conflict");
      setUnreadableDraft(raw);
      setNotice(
        "This editor cannot open the saved draft. Download the original before reopening the saved page.",
      );
      return;
    }
    controls.current = {
      discardDownloadedDraft() {
        // Keep a separate copy before resetting the live draft.
        const draft = retainedDrafts.get(storageKey);
        if (draft) {
          retainedDrafts.set(`${storageKey}:recovery`, draft);
          try {
            sessionStorage.setItem(`${storageKey}:recovery`, draft);
          } catch {
            /* Keep the copy in this tab. */
          }
        }
        discarded = true;
        retainedDrafts.delete(storageKey);
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          /* Storage can be unavailable. */
        }
      },
      download() {
        if (session.revision < 0) return false;
        downloadDraft(
          JSON.stringify(session.document.blocks(), null, 2),
          "journl-collaboration-draft.json",
        );
        return true;
      },
      async prepareWriter() {
        const revision = await session.flush();
        if (revision !== undefined) return revision;
        throw new Error(
          "Wait for your edits to save before asking the agent to write.",
        );
      },
      refresh() {
        session.refresh();
      },
      runAgent(undo) {
        if (!session.canSubmit) return;
        const target = session.document
          .blocks()
          .find((block) => block.type === "paragraph");
        if (!target && !undo) {
          setNotice("Add a paragraph before running the agent.");
          return;
        }
        const action: Commit["action"] | undefined = undo
          ? { commitId: undo, kind: "undo" }
          : target && {
              expected: JSON.stringify(target),
              kind: "agent",
              target: target.id,
            };
        if (!action) return;
        if (session.submit(action)) {
          setNotice("");
          setProposal(undefined);
        }
      },
    };
    return () => {
      disposed = true;
      if (pendingWrite) {
        drainingSessions.set(storageKey, () => session.close());
        void session.flush();
      } else session.close();
      controls.current = null;
    };
  }, [api, generation, pageId, storageKey, writer]);

  function reopen() {
    if (unreadableDraft) {
      downloadDraft(
        unreadableDraft,
        "journl-unreadable-collaboration-draft.json",
      );
      const recoveryKey = `${storageKey}:recovery:${createEditorId()}`;
      retainedDrafts.set(recoveryKey, unreadableDraft);
      retainedDrafts.delete(storageKey);
      try {
        sessionStorage.setItem(recoveryKey, unreadableDraft);
      } catch {
        // The downloaded and in-memory copies are still available.
      }
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // Browser storage can be unavailable.
      }
      setUnreadableDraft(undefined);
    } else {
      if (!controls.current?.download()) return;
      controls.current.discardDownloadedDraft();
    }
    setShared(undefined);
    setStatus("connecting");
    setNotice("");
    restart((value) => value + 1);
  }

  return {
    busy,
    controls,
    generation,
    lastAgent,
    notice,
    proposal,
    reopen,
    shared,
    status,
    titleDraft,
    unreadableDraft,
    writer: writer.session,
  };
}

function downloadDraft(value: string, name: string) {
  const url = URL.createObjectURL(
    new Blob([value], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
