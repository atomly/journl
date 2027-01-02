import { readSaved, type Saved } from "../collaboration/wire";

/** Carries short messages between the servers of an app. */
export type Broker = {
  /**
   * After `save`, and before the tab hears that it is saved. If this fails, the
   * tab sends the change again, and this is called again. A message is shorter
   * than 8000 bytes, which is the most that PostgreSQL sends.
   */
  publish(message: string): Promise<void>;
  /**
   * The package calls this once for each server. Pass on what it hands you, and
   * also what this server published itself.
   */
  subscribe(listener: {
    onMessage(message: string): void;
    /**
     * Whenever the connection is there, so also after it was gone. What others
     * sent in the meantime is lost, and is read again then.
     */
    onConnect(): void;
  }): Promise<void>;
};

/** PostgreSQL refuses a message of 8000 bytes or more. */
const MAX_BYTES = 7999;

type Listener = (saved: Saved) => void;
type Connection = {
  /** Resolves once messages arrive. */
  ready: Promise<void>;
  /** Aborts when the connection was gone. Messages may have been missed. */
  missed: AbortSignal;
};
export type Hub = ReturnType<typeof createHub>;

/** Tells the open tabs of all servers what was saved. */
export function createHub(broker?: Broker) {
  const listeners = new Map<string, Set<Listener>>();
  let ready: Promise<void> | undefined;
  let missed = new AbortController();

  function receive(message: string) {
    const saved = readSaved(message);
    for (const listener of (saved && listeners.get(saved.documentId)) ?? [])
      if (saved) listener(saved);
  }

  /** Share one subscription among all streams of this server. */
  function connect(): Connection {
    ready ??= new Promise((resolve, reject) => {
      if (!broker) return resolve();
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
          onMessage: receive,
        })
        .catch((error) => {
          // The next stream tries again.
          ready = undefined;
          reject(error);
        });
    });
    return { missed: missed.signal, ready };
  }

  return {
    /**
     * Hear about the saves of a set of documents.
     *
     * Wait for `ready` before reading the documents. Otherwise a save between
     * the read and the subscription would go unnoticed.
     */
    follow(
      documentIds: readonly string[],
      listener: Listener,
    ): Connection & { unsubscribe(): void } {
      for (const id of documentIds) {
        const current = listeners.get(id) ?? new Set();
        listeners.set(id, current.add(listener));
      }
      return {
        ...connect(),
        unsubscribe() {
          for (const id of documentIds) {
            const current = listeners.get(id);
            if (current?.delete(listener) && !current.size)
              listeners.delete(id);
          }
        },
      };
    },
    /** An edit that does not fit is left out, and tabs read it instead. */
    async publish(saved: Omit<Saved, "type">) {
      const event: Saved = { ...saved, type: "revision" };
      let message = JSON.stringify(event);
      if (new TextEncoder().encode(message).length > MAX_BYTES)
        message = JSON.stringify({ ...event, update: undefined });
      if (broker) await broker.publish(message);
      else receive(message);
    },
  };
}
