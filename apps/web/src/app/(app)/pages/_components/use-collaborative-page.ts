"use client";

import {
  createCollaborativeDocument,
  mergeCollaborationUpdates,
} from "@acme/better-editor/engine/collaboration";
import { createEditorId } from "@acme/better-editor/engine/id";
import type { Page } from "@acme/db/schema";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CollaborativeEditSession } from "~/ai/client/document-edit-session";
import { subscribeCollaborationEvents } from "~/components/editor/collaboration-events";
import {
  collaborationProtocol,
  scriptedAgentRewrite,
} from "~/components/editor/collaboration-protocol";
import { useDraftActivity } from "~/components/editor/draft-activity-provider";
import { usePageDraft } from "~/components/editor/page-drafts-provider";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useTRPC, useTRPCClient } from "~/trpc/react";

export type SharedDocument = ReturnType<typeof createCollaborativeDocument>;
const initialSyncRetryMs = 1_250;
const staleAfterMs = 2_500;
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

function encode(bytes: Uint8Array) {
  let string = "";
  for (let i = 0; i < bytes.length; i += 8192)
    string += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(string);
}

function decode(value: string) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

const retainedDrafts = new Map<string, string>();
type AgentRuns = { pending?: string; committed?: string };
const retainedRuns = new Map<string, AgentRuns>();

type Status = "connecting" | "ready" | "offline" | "conflict" | "reload";

export function useCollaborativePage({ page }: { page: Page }) {
  const pageId = page.id;
  const title = page.title;
  const { setView } = useJournlAgent();
  const api = useTRPCClient().pageCollaboration;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [active, setActive] = useState(page.collaboration_enabled);
  const { draft: titleDraft } = usePageDraft(
    { ...page, collaboration_enabled: true },
    {
      blocks: undefined,
      documentId: page.document_id,
      title,
      updatedAt: page.updated_at,
    },
  );
  useEffect(
    () => () => {
      void titleDraft.flush();
    },
    [titleDraft],
  );
  const [acceptedRevision, setAcceptedRevision] = useState<number>();
  useEffect(() => {
    if (acceptedRevision === undefined) return;
    for (const queryKey of [
      trpc.references.getPreviews.queryKey(),
      trpc.references.getEmbedContent.queryKey(),
      trpc.references.listBacklinks.queryKey(),
      trpc.references.listOccurrences.queryKey(),
      trpc.references.queryNeighbors.queryKey(),
      trpc.references.getGraph.infiniteQueryKey(),
    ])
      void queryClient.invalidateQueries({ queryKey });
  }, [acceptedRevision, queryClient, trpc]);
  const [shared, setShared] = useState<SharedDocument>();
  const [status, setStatus] = useState<Status>("connecting");
  const [streamConnected, setStreamConnected] = useState(false);
  const [notice, setNotice] = useState("");
  const [unreadableDraft, setUnreadableDraft] = useState<string>();
  const [proposal, setProposal] = useState<string>();
  const [lastAgent, setLastAgent] = useState<string>();
  const [busy, setBusy] = useState(false);
  const activity = useDraftActivity();
  useEffect(() => {
    if (!active || !activity) return;
    activity.trackShared({
      busy,
      href: `/pages/${pageId}`,
      id: pageId,
      status,
      title,
    });
    return () => activity.releaseShared(pageId);
  }, [active, activity, busy, pageId, status, title]);
  const [generation, restart] = useState(0);
  const controls = useRef<{
    runAgent: (undo?: string) => void;
    download: () => boolean;
    discardDownloadedDraft: () => void;
    prepareWriter: () => Promise<number>;
    refresh: () => void;
  } | null>(null);
  useEffect(() => {
    if (!active) return;
    setView({ id: pageId, name: "page", title });
    return () => setView({ name: "other" });
  }, [active, pageId, setView, title]);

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
    if (!active) return;
    const input = { pageId, protocol };
    let raw = retainedDrafts.get(storageKey);
    let recovered:
      | {
          pending?: Commit;
          buffered?: { base: number; update: string };
          snapshot: string;
          revision: number;
        }
      | undefined;
    let doc: SharedDocument;
    let buffered: Uint8Array[];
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
      buffered = recovered?.buffered ? [decode(recovered.buffered.update)] : [];
      doc = createCollaborativeDocument(
        recovered ? { update: decode(recovered.snapshot) } : undefined,
      );
    } catch {
      setStatus("conflict");
      setUnreadableDraft(raw);
      setNotice(
        "This editor cannot open the saved draft. Download the original before reopening the saved page.",
      );
      return;
    }
    let revision = recovered?.revision ?? -1;
    let localRevision = revision;
    let announcedRevision = revision;
    let inflight = recovered?.pending;
    let base = recovered?.buffered?.base ?? revision;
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
    let discarded = false;
    let visibleSinceSync = !document.hidden;
    let wasConnected = false;

    function saveDraft() {
      if (discarded || disposed) return;
      try {
        if (!inflight && !buffered.length) {
          retainedDrafts.delete(storageKey);
          sessionStorage.removeItem(storageKey);
          return;
        }
        const draft = JSON.stringify({
          buffered: buffered.length
            ? { base, update: encode(mergeCollaborationUpdates(buffered)) }
            : undefined,
          pending: inflight,
          revision,
          snapshot: encode(doc.snapshot()),
        });
        retainedDrafts.set(storageKey, draft);
        sessionStorage.setItem(storageKey, draft);
      } catch {
        if (!disposed)
          setNotice(
            "Browser storage is unavailable. Download a copy before leaving.",
          );
      }
    }

    function publishReady() {
      setShared(doc);
      setStatus("ready");
    }

    function acceptRevision(next: number) {
      if (next !== revision) {
        if (revision >= 0) setAcceptedRevision(next);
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
      }
      revision = next;
      localRevision = Math.max(localRevision, next);
    }

    function canMerge(agentRevision: number | undefined) {
      // Keep the draft intact until the server checks local edits against a rewrite.
      return (
        (!inflight && !buffered.length) ||
        (agentRevision !== undefined && agentRevision <= revision)
      );
    }

    function sync(lock = false) {
      if (disposed || pageLeaving || blocked || document.hidden) return;
      if (lock) {
        if (!waitingForSync) syncGeneration++;
        waitingForSync = true;
        setStatus("connecting");
      }
      if (flight) return;
      clearTimeout(timer);
      const checkGeneration = syncGeneration;
      let reading = false;
      flight = (async () => {
        if (!inflight && buffered.length) {
          inflight = {
            action: {
              base,
              kind: "human",
              update: encode(mergeCollaborationUpdates(buffered)),
            },
            id: createEditorId(),
          };
          buffered = [];
          saveDraft();
        }
        if (inflight) {
          const sent = inflight;
          try {
            const accepted = await api.commit.mutate({ ...input, ...sent });
            if (
              sent.action.kind === "human" &&
              sent.action.base === localRevision &&
              accepted.revision === localRevision + 1
            ) {
              // Our local document already contains the acknowledged edit.
              localRevision = accepted.revision;
              if (base === sent.action.base) base = localRevision;
            }
          } catch (error) {
            if (errorCode(error) !== "CONFLICT" || sent.action.kind === "human")
              throw error;
            if (!disposed) {
              setNotice(
                error instanceof Error
                  ? error.message
                  : "The paragraph changed.",
              );
              if (sent.action.kind === "agent")
                setProposal(scriptedAgentRewrite);
            }
            inflight = undefined;
            saveDraft();
          }
          if (inflight) {
            if (!disposed && sent.action.kind === "agent") {
              writer.keep({ ...writer.get(), committed: sent.id });
              setLastAgent(sent.id);
            }
            if (!disposed && sent.action.kind === "undo") {
              writer.clear();
              setLastAgent(undefined);
            }
            inflight = undefined;
            saveDraft();
          }
        }
        if (disposed) return;
        // A read consumes the notification even if the server returns an older revision.
        announcedRevision = -1;
        reading = true;
        const result = await api.sync.query({
          ...input,
          revision,
          ...(revision >= 0 ? { vector: encode(doc.stateVector()) } : {}),
        });
        reading = false;
        if (disposed || pageLeaving || !canMerge(result.agentRevision)) return;
        // A streamed revision can arrive while this read is in flight.
        if (result.revision >= revision) {
          if (result.update) doc.applyUpdate(decode(result.update));
          acceptRevision(result.revision);
          saveDraft();
        }
        if (checkGeneration !== syncGeneration || document.hidden) return;
        lastChecked = Date.now();
        retryDelay = initialSyncRetryMs;
        waitingForSync = false;
        visibleSinceSync = !document.hidden;
        publishReady();
      })()
        .catch((error: unknown) => {
          if (disposed || pageLeaving) return;
          const code = errorCode(error);
          blocked =
            code === "CONFLICT" ||
            code === "PRECONDITION_FAILED" ||
            code === "BAD_REQUEST" ||
            code === "UNAUTHORIZED" ||
            code === "NOT_FOUND" ||
            code === "FORBIDDEN" ||
            code === "PAYLOAD_TOO_LARGE";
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
          setStatus(
            code === "PRECONDITION_FAILED"
              ? "reload"
              : blocked
                ? "conflict"
                : retryRead
                  ? "connecting"
                  : "offline",
          );
          if (blocked) {
            unsubscribeEvents?.();
            setNotice(
              error instanceof Error
                ? error.message
                : "The server could not accept this edit.",
            );
          }
          setShared((value) => value ?? (revision >= 0 ? doc : undefined));
          saveDraft();
        })
        .finally(() => {
          flight = undefined;
          if (disposed) {
            doc.destroy();
            return;
          }
          setBusy(Boolean(inflight || buffered.length));
          if (blocked || pageLeaving) return;
          if (
            checkGeneration !== syncGeneration ||
            (!waitingForSync && announcedRevision > revision)
          )
            timer = setTimeout(sync, 0);
          else if (waitingForSync) timer = setTimeout(sync, retryDelay);
          else if (buffered.length) timer = setTimeout(sync, 100);
        });
    }

    const unsubscribe = doc.subscribeLocal((update) => {
      if (!buffered.length) base = localRevision;
      buffered.push(update);
      setBusy(true);
      saveDraft();
      if (!flight && buffered.length === 1) {
        clearTimeout(timer);
        timer = setTimeout(() => sync(), 100);
      }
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
      setStatus("offline");
      syncGeneration++;
      saveDraft();
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      navigationStarted = Date.now();
      if (!buffered.length && !inflight) return;
      saveDraft();
      event.preventDefault();
    };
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
        if (revision < 0) return false;
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(doc.blocks(), null, 2)], {
            type: "application/json",
          }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "journl-collaboration-draft.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
      },
      async prepareWriter() {
        if (blocked || disposed || document.hidden)
          throw new Error(
            "Open the saved page before asking the agent to write.",
          );
        for (let round = 0; round < 3; round++) {
          sync();
          await flight;
          if (!waitingForSync && revision >= 0 && !inflight && !buffered.length)
            return revision;
          if (blocked || disposed) break;
        }
        throw new Error(
          "Wait for your edits to save before asking the agent to write.",
        );
      },
      refresh() {
        sync();
      },
      runAgent(undo) {
        if (inflight || buffered.length || waitingForSync || blocked) return;
        const target = doc.blocks().find((block) => block.type === "paragraph");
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
        setNotice("");
        setProposal(undefined);
        setBusy(true);
        inflight = { action, id: createEditorId() };
        saveDraft();
        sync();
      },
    };
    unsubscribeEvents = subscribeCollaborationEvents(pageId, {
      connection(connected) {
        setStreamConnected(connected);
        const lostConnection = wasConnected && !connected;
        wasConnected = connected;
        if (lostConnection) {
          // EventSource hides HTTP errors. Check access once before retrying the stream.
          syncGeneration++;
          sync();
        }
      },
      revision(next, update, agentRevision) {
        if (next <= revision) return;
        if (
          update &&
          revision >= 0 &&
          next === revision + 1 &&
          canMerge(agentRevision) &&
          !waitingForSync &&
          !blocked &&
          !disposed &&
          !pageLeaving &&
          !document.hidden
        ) {
          try {
            doc.applyUpdate(decode(update));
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
    setBusy(Boolean(inflight || buffered.length));
    sync();
    return () => {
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
      controls.current = null;
      if (!flight) doc.destroy();
    };
  }, [active, api, generation, pageId, storageKey, writer]);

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

  async function enable() {
    setBusy(true);
    try {
      await api.enable.mutate({ pageId, protocol });
      setActive(true);
    } catch {
      setNotice("Could not enable collaboration for this page.");
    } finally {
      setBusy(false);
    }
  }

  return {
    active,
    busy,
    controls,
    enable,
    generation,
    lastAgent,
    notice,
    proposal,
    reopen,
    shared,
    status,
    streamConnected,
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
