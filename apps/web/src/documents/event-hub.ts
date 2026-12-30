import { broker } from "@acme/db/broker";
import type { DocumentEvent } from "./events";
import { parseDocumentEvent } from "./publish-event";

type Listener = (event: DocumentEvent) => void;
type Connection = {
  /** Resolves once events arrive. */
  ready: Promise<void>;
  /** Aborts when the connection ends. Events may have been missed after that. */
  lost: AbortSignal;
};

const listeners = new Map<string, Set<Listener>>();
let connection: Connection | undefined;

/** Share one subscription among all streams in this server process. */
function connect(): Connection {
  if (connection) return connection;
  const lost = new AbortController();
  const end = () => {
    if (connection === current) connection = undefined;
    lost.abort();
  };
  const current: Connection = {
    lost: lost.signal,
    ready: broker.subscribe((message) => {
      const event = parseDocumentEvent(message);
      if (!event) return;
      for (const listener of listeners.get(event.documentId) ?? [])
        listener(event);
    }, end),
  };
  // A failed attempt must not be reused by the next stream.
  current.ready.catch(end);
  connection = current;
  return current;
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
