import {
  DocumentError,
  type DocumentTransport,
  type DocumentWrite,
} from "@acme/better-editor/collaboration/document-transport";
import type { EditStorage } from "@acme/better-editor/collaboration/edit-storage";
import { indexedDbStorage } from "@acme/better-editor/collaboration/indexed-db-storage";
import { createEventStream } from "@acme/better-editor/collaboration/sse";
import { recheckSession } from "~/auth/recheck-session";
import { type DocumentEvent, zDocumentEvent } from "~/documents/events";
import { documentProtocol, maxWriteSize } from "~/documents/protocol";
import { createApiClient } from "~/trpc/react";
import { errorCode } from "./error-code";

/** How the documents of one account are saved, in this browser and on the server. */
export type DocumentSync = {
  transport: DocumentTransport;
  /** Keeps unsent edits on this device. */
  storage: EditStorage;
  /**
   * Follow everything that happens to a document, including saves of this tab.
   * See `documents/events.ts`.
   *
   * @returns A function that stops following.
   */
  follow(
    documentId: string,
    listener: (event: DocumentEvent) => void,
  ): () => void;
  /**
   * Hear about every document that changed, here or elsewhere.
   *
   * @returns A function that stops listening.
   */
  onSaved(listener: () => void): () => void;
};

const byAccount = new Map<string, DocumentSync>();

/**
 * Edits are still sent after their editor closed, and while another layout is
 * open. So this belongs to the tab, not to a component.
 */
export function documentSync(account: string): DocumentSync {
  // A server renders for many people. It must not remember any of them.
  if (typeof window === "undefined") return createDocumentSync(account);
  let sync = byAccount.get(account);
  if (!sync) {
    sync = createDocumentSync(account);
    byAccount.set(account, sync);
  }
  return sync;
}

/** All open documents in a tab share one connection. */
const subscribeToEvents = createEventStream<DocumentEvent>({
  decode(data) {
    const { data: event } = zDocumentEvent.safeParse(JSON.parse(data));
    // An open tab can be older than the server. Ignore events it does not know.
    return event && { documentId: event.documentId, event };
  },
  url(documentIds) {
    const params = new URLSearchParams();
    for (const id of documentIds) params.append("document", id);
    return `/api/collaboration/events?${params}`;
  },
});

function createDocumentSync(account: string): DocumentSync {
  const api = createApiClient({ onUnauthorized: recheckSession });
  const caller = { account, protocol: documentProtocol };
  const followers = new Map<string, Set<(event: DocumentEvent) => void>>();
  const savedListeners = new Set<() => void>();
  /** The latest revision that anyone here heard of. */
  const revisions = new Map<string, number>();

  function heard(documentId: string, revision: number, isNew: boolean) {
    const known = revisions.get(documentId);
    if (known !== undefined && known >= revision) return;
    revisions.set(documentId, revision);
    if (isNew || known !== undefined)
      for (const listener of [...savedListeners]) listener();
  }

  return {
    follow(documentId, listener) {
      const listeners = followers.get(documentId) ?? new Set();
      followers.set(documentId, listeners.add(listener));
      const stop = subscribeToEvents(documentId, {
        connection() {},
        event: listener,
      });
      return () => {
        stop();
        listeners.delete(listener);
        if (!listeners.size) followers.delete(documentId);
      };
    },
    onSaved(listener) {
      savedListeners.add(listener);
      return () => void savedListeners.delete(listener);
    },
    storage: indexedDbStorage(account),
    transport: {
      async commit(write) {
        // The host would refuse it with an answer that looks like a lost
        // connection, and it would be tried again forever.
        if (sizeOf(write) > maxWriteSize) throw new DocumentError("refused");
        const receipt = await explained(
          api.document.commit.mutate({ ...caller, ...write }),
        );
        if (receipt.saved) {
          const { documentId } = write;
          const { revision } = receipt.latest;
          heard(documentId, revision, true);
          // The event about it can arrive later, or not at all.
          for (const listener of [...(followers.get(documentId) ?? [])])
            listener({ documentId, revision, type: "revision" });
        }
        return receipt;
      },
      read: (documentId, stateVector) =>
        explained(
          api.document.read.query({ ...caller, documentId, stateVector }),
        ),
      subscribe: (documentId, { connected, update }) =>
        subscribeToEvents(documentId, {
          connection: connected,
          event(event) {
            if (event.type !== "revision") return;
            // The first one only says what is saved already.
            heard(documentId, event.revision, false);
            update(event);
          },
        }),
    },
  };
}

const sizeOf = ({ baseState, resumes, stateVector, update }: DocumentWrite) =>
  [baseState, resumes, stateVector, update].join("").length;

/** Tell the editor when trying again cannot help. */
async function explained<Result>(request: Promise<Result>) {
  try {
    return await request;
  } catch (cause) {
    const reason = reasonOf(cause);
    throw reason ? new DocumentError(reason, { cause }) : cause;
  }
}

function reasonOf(error: unknown): DocumentError["reason"] | undefined {
  switch (errorCode(error)) {
    case "PRECONDITION_FAILED":
      return "outdated";
    case "NOT_FOUND":
    case "FORBIDDEN":
      return "missing";
    case "BAD_REQUEST":
    case "PAYLOAD_TOO_LARGE":
      return "refused";
  }
}
