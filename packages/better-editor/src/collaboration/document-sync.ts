import type { z } from "zod/v4";
import type { DocumentDefinition } from "../spec/types";
import { DocumentError, type DocumentTransport } from "./document-transport";
import type { EditStorage } from "./edit-storage";
import { indexedDbStorage } from "./indexed-db-storage";
import { createEventStream } from "./sse";
import {
  documentVersion,
  MAX_WRITE_SIZE,
  readSaved,
  type Saved,
  zProblem,
  zReceipt,
  zUpdate,
} from "./wire";

/** How documents are saved, in this browser and on the server. */
export type DocumentSync = {
  transport: DocumentTransport;
  /** Keeps unsent edits on this device. */
  storage: EditStorage;
  /**
   * Follow the saves of a document, including those of this tab.
   *
   * @returns A function that stops following.
   */
  follow(documentId: string, listener: (saved: Saved) => void): () => void;
  /**
   * Hear which document changed, here or elsewhere.
   *
   * @returns A function that stops listening.
   */
  onSaved(listener: (documentId: string) => void): () => void;
};

/**
 * Save documents through an `EditorServer`. Edits are still sent after their
 * editor closed, so keep the result for as long as the tab is open.
 *
 * @param options.storageKey - Unsent text stays on this device under this key.
 *   Only the same key finds it.
 * @param options.fetch - Sends the requests, for example to look at the answers.
 * @param options.url - Where the handlers of the server are, such as
 *   `"/api/editor"`.
 */
export function createDocumentSync({
  definition,
  // Read it late, so that a test or a tool can replace it.
  fetch = (...request) => globalThis.fetch(...request),
  storageKey,
  url,
}: {
  definition: DocumentDefinition;
  fetch?: typeof globalThis.fetch;
  storageKey: string;
  url: string;
}): DocumentSync {
  const version = documentVersion(definition);
  const followers = new Map<string, Set<(saved: Saved) => void>>();
  const savedListeners = new Set<(documentId: string) => void>();
  /** The latest revision that anyone here heard of. */
  const revisions = new Map<string, number>();

  /** All open documents share one connection. */
  const subscribe = createEventStream<Saved>({
    decode(data) {
      // An open tab can be older than the server. Ignore what it does not know.
      const event = readSaved(data);
      return event && { documentId: event.documentId, event };
    },
    url(documentIds) {
      const params = new URLSearchParams();
      for (const id of documentIds) params.append("document", id);
      return `${url}/changes?${params}`;
    },
  });

  async function send<Answer>(
    action: "read" | "save",
    body: object,
    zAnswer: z.ZodType<Answer>,
  ) {
    const response = await fetch(`${url}/${action}`, {
      body: JSON.stringify({ ...body, version }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
    if (response.ok) return zAnswer.parse(await response.json());
    // Only the server knows whether trying again can help. A proxy or a host
    // can answer with any status.
    const problem = zProblem.safeParse(await response.json().catch(() => {}));
    if (problem.success) throw new DocumentError(problem.data.error);
    throw new Error(`The editor server answered with ${response.status}.`);
  }

  function heard(documentId: string, revision: number, isNew: boolean) {
    const known = revisions.get(documentId);
    if (known !== undefined && known >= revision) return;
    revisions.set(documentId, revision);
    if (isNew || known !== undefined)
      for (const listener of [...savedListeners]) listener(documentId);
  }

  return {
    follow(documentId, listener) {
      const listeners = followers.get(documentId) ?? new Set();
      followers.set(documentId, listeners.add(listener));
      const stop = subscribe(documentId, {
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
    storage: indexedDbStorage(storageKey),
    transport: {
      async commit(write) {
        // The host would refuse it with an answer that looks like a lost
        // connection, and it would be tried again forever.
        if (write.known.length + write.update.length > MAX_WRITE_SIZE)
          throw new DocumentError("refused");
        const receipt = await send("save", write, zReceipt);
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
      read: (documentId, known) => send("read", { documentId, known }, zUpdate),
      subscribe: (documentId, { connected, update }) =>
        subscribe(documentId, {
          connection: connected,
          event(event) {
            // The first one only says what is saved already.
            heard(documentId, event.revision, false);
            update(event);
          },
        }),
    },
  };
}
