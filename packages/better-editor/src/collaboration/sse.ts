/** First delay before reconnecting. It doubles after each failure. */
const INITIAL_RETRY_MS = 500;
const MAX_RETRY_MS = 15_000;
/** How long a new connection may take to deliver its first event. */
const OPEN_TIMEOUT_MS = 15_000;
/** Longest silence from a working server, which sends heartbeats while idle. */
const HEARTBEAT_TIMEOUT_MS = 30_000;

type TimeoutId = ReturnType<typeof setTimeout>;

/** Receives what happens to one document. */
export type StreamListener<Event> = {
  /**
   * The stream connected or dropped. Called once immediately with the current
   * state. It does not drop while the page is hidden.
   */
  connection(connected: boolean): void;
  event(event: Event): void;
};

/**
 * Create one server-sent event stream shared by every document open in a tab.
 *
 * Browsers limit connections per site, so documents share a stream that is
 * reopened when the set of documents changes. It closes while the tab is
 * hidden, offline or in the back/forward cache, and reconnects with growing
 * delays after failures.
 *
 * The server must send at least one event when a stream opens. It may also send
 * a named `heartbeat` while idle, and `rotate` to ask for an immediate reconnect.
 *
 * @param options.url - Stream address for a set of document IDs.
 * @param options.decode - Reads one message. Return undefined to ignore it.
 * @returns A function that subscribes to one document and returns its unsubscribe.
 */
export function createSseTransport<Event>(options: {
  url(documentIds: string[]): string;
  decode(data: string): { documentId: string; event: Event } | undefined;
}) {
  const subscriptions = new Map<string, Set<StreamListener<Event>>>();
  let source: EventSource | undefined;
  let connected = false;
  let suspended = false;
  let reconnectTimeoutId: TimeoutId | undefined;
  let watchdogTimeoutId: TimeoutId | undefined;
  let retryMs = INITIAL_RETRY_MS;

  function notifyConnection(next: boolean) {
    if (connected === next) return;
    connected = next;
    for (const listeners of subscriptions.values()) {
      for (const listener of listeners) listener.connection(next);
    }
  }

  function closeSource() {
    clearTimeout(reconnectTimeoutId);
    clearTimeout(watchdogTimeoutId);
    source?.close();
    source = undefined;
  }

  function connect() {
    closeSource();
    // Closing the stream of a hidden page is not a failure to look into.
    if (suspended || document.hidden) return;
    if (!subscriptions.size || !navigator.onLine) {
      notifyConnection(false);
      return;
    }
    const current = new EventSource(options.url([...subscriptions.keys()]));
    source = current;
    let receivedBaseline = false;
    const failed = () => {
      if (source !== current) return;
      closeSource();
      notifyConnection(false);
      // Random jitter keeps many tabs from reconnecting at the same moment.
      const delay = Math.min(MAX_RETRY_MS, retryMs * (1 + Math.random() / 2));
      retryMs = Math.min(MAX_RETRY_MS, retryMs * 2);
      reconnectTimeoutId = setTimeout(connect, delay);
    };
    // A dead connection can stay "open" without an error. Silence means failure.
    const armWatchdog = (delay: number) => {
      clearTimeout(watchdogTimeoutId);
      watchdogTimeoutId = setTimeout(failed, delay);
    };
    armWatchdog(OPEN_TIMEOUT_MS);
    current.onerror = failed;
    current.addEventListener("heartbeat", () => {
      if (source === current && receivedBaseline)
        armWatchdog(HEARTBEAT_TIMEOUT_MS);
    });
    current.addEventListener("rotate", () => {
      if (source !== current) return;
      closeSource();
      scheduleConnection();
    });
    current.onmessage = ({ data }) => {
      if (source !== current) return;
      let message: ReturnType<typeof options.decode>;
      try {
        message = options.decode(data);
      } catch {
        return;
      }
      if (!message) return;
      retryMs = INITIAL_RETRY_MS;
      receivedBaseline = true;
      armWatchdog(HEARTBEAT_TIMEOUT_MS);
      notifyConnection(true);
      for (const listener of subscriptions.get(message.documentId) ?? [])
        listener.event(message.event);
    };
  }

  /** Reconnect once, after the current batch of subscription changes. */
  function scheduleConnection() {
    clearTimeout(reconnectTimeoutId);
    reconnectTimeoutId = setTimeout(connect, 0);
  }

  function suspend() {
    suspended = true;
    closeSource();
  }

  function resume() {
    suspended = false;
    scheduleConnection();
  }

  return function subscribe(
    documentId: string,
    listener: StreamListener<Event>,
  ) {
    if (typeof EventSource === "undefined") return () => {};
    if (!subscriptions.size) {
      document.addEventListener("visibilitychange", scheduleConnection);
      window.addEventListener("online", scheduleConnection);
      window.addEventListener("offline", scheduleConnection);
      window.addEventListener("pagehide", suspend);
      window.addEventListener("pageshow", resume);
    }

    let listeners = subscriptions.get(documentId);
    if (!listeners) {
      listeners = new Set();
      subscriptions.set(documentId, listeners);
      scheduleConnection();
    }
    listeners.add(listener);
    listener.connection(connected);

    return () => {
      if (!listeners.delete(listener)) return;
      if (!listeners.size) {
        subscriptions.delete(documentId);
        scheduleConnection();
      }
      if (!subscriptions.size) {
        document.removeEventListener("visibilitychange", scheduleConnection);
        window.removeEventListener("online", scheduleConnection);
        window.removeEventListener("offline", scheduleConnection);
        window.removeEventListener("pagehide", suspend);
        window.removeEventListener("pageshow", resume);
        suspended = false;
        retryMs = INITIAL_RETRY_MS;
        closeSource();
        notifyConnection(false);
      }
    };
  };
}
