import { broker } from "@acme/db/broker";
import type { DocumentEvent } from "./events";
import { parseDocumentEvent } from "./publish-event";

type Listener = (event: DocumentEvent) => void;
type Connection = {
  /** Resolves once events arrive. */
  ready: Promise<void>;
  /** Aborts when the connection was gone. Events may have been missed. */
  missed: AbortSignal;
};

const listeners = new Map<string, Set<Listener>>();
let ready: Promise<void> | undefined;
let missed = new AbortController();

/** Share one subscription among all streams in this server process. */
function connect(): Connection {
  ready ??= new Promise((resolve, reject) => {
    let isFirst = true;
    broker
      .subscribe({
        onConnect() {
          if (!isFirst) {
            const before = missed;
            missed = new AbortController();
            before.abort();
          }
          isFirst = false;
          resolve();
        },
        onMessage(message) {
          const event = parseDocumentEvent(message);
          if (!event) return;
          for (const listener of listeners.get(event.documentId) ?? [])
            listener(event);
        },
      })
      .catch(reject);
  });
  return { missed: missed.signal, ready };
}

/**
 * Hear about the saves of a set of documents.
 *
 * Wait for `ready` before reading the documents. Otherwise a commit between the
 * read and the subscription would go unnoticed.
 */
export function subscribeToDocuments(
  documentIds: readonly string[],
  listener: Listener,
): Connection & { unsubscribe: () => void } {
  for (const id of documentIds) {
    const current = listeners.get(id) ?? new Set();
    current.add(listener);
    listeners.set(id, current);
  }
  return {
    ...connect(),
    unsubscribe() {
      for (const id of documentIds) {
        const current = listeners.get(id);
        if (current?.delete(listener) && !current.size) listeners.delete(id);
      }
    },
  };
}
