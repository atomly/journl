import { listenForNotifications } from "@acme/db/client";
import {
  type DocumentSignal,
  documentEventChannel,
  parseDocumentSignal,
} from "./publish-event";

type Listener = (signal: DocumentSignal) => void;
type Connection = {
  /** Resolves when PostgreSQL is delivering notifications. */
  ready: Promise<void>;
  /** Aborts when the connection ends. Signals may have been missed after that. */
  lost: AbortSignal;
};

const listeners = new Map<string, Set<Listener>>();
let connection: Connection | undefined;

/** Share one PostgreSQL connection among all streams in this server process. */
function connect(): Connection {
  if (connection) return connection;
  const lost = new AbortController();
  const end = () => {
    if (connection === current) connection = undefined;
    lost.abort();
  };
  const current: Connection = {
    lost: lost.signal,
    ready: listenForNotifications(
      documentEventChannel,
      (payload) => {
        const signal = parseDocumentSignal(payload);
        if (!signal) return;
        for (const listener of listeners.get(signal.documentId) ?? [])
          listener(signal);
      },
      end,
    ),
  };
  // A failed attempt must not be reused by the next stream.
  current.ready.catch(end);
  connection = current;
  return current;
}

/**
 * Receive signals about a set of documents.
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
