import type { DocumentNotifications } from "./document-server";
import { type DocumentSignal, isSaved, readSignal } from "./signals";

type Listener = (signal: DocumentSignal, documentId: string) => void;
type Connection = {
  /** Resolves when notifications are being delivered. */
  ready: Promise<void>;
  /** Aborts when the connection ends. Signals may have been missed after that. */
  lost: AbortSignal;
};
export type EventHub = ReturnType<typeof createEventHub>;

/** Share one connection among all streams in this server process. */
export function createEventHub(
  subscribe: DocumentNotifications<never>["subscribe"],
) {
  const listeners = new Map<string, Set<Listener>>();
  let connection: Connection | undefined;

  function connect(): Connection {
    if (connection) return connection;
    const lost = new AbortController();
    const end = () => {
      if (connection === current) connection = undefined;
      lost.abort();
    };
    const current: Connection = {
      lost: lost.signal,
      ready: subscribe((message) => {
        const signal = readSignal(message);
        if (!signal) return;
        const ids = isSaved(signal) ? [signal.documentId] : signal.documentIds;
        for (const id of ids)
          for (const listener of listeners.get(id) ?? []) listener(signal, id);
      }, end),
    };
    // A failed attempt must not be reused by the next stream.
    current.ready.catch(end);
    connection = current;
    return current;
  }

  /**
   * Receive signals about a set of documents.
   *
   * Wait for `ready` before reading the documents. Otherwise a save between
   * the read and the subscription would go unnoticed.
   */
  return function follow(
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
  };
}
