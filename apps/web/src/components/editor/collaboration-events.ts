type Subscription = {
  revision(revision: number, update?: string, agentRevision?: number): void;
  connection(connected: boolean): void;
};

const subscriptions = new Map<string, Set<Subscription>>();
const initialRetryMs = 500;
const maxRetryMs = 15_000;
const openTimeoutMs = 15_000;
const heartbeatTimeoutMs = 30_000;
let source: EventSource | undefined;
let connected = false;
let suspended = false;
let reconnect: ReturnType<typeof setTimeout> | undefined;
let watchdog: ReturnType<typeof setTimeout> | undefined;
let retryMs = initialRetryMs;

function notifyConnection(next: boolean) {
  if (connected === next) return;
  connected = next;
  for (const listeners of subscriptions.values()) {
    for (const listener of listeners) listener.connection(next);
  }
}

function closeSource() {
  clearTimeout(reconnect);
  clearTimeout(watchdog);
  source?.close();
  source = undefined;
}

function connect() {
  closeSource();
  if (
    !subscriptions.size ||
    suspended ||
    document.hidden ||
    !navigator.onLine
  ) {
    notifyConnection(false);
    return;
  }
  const params = new URLSearchParams();
  for (const id of subscriptions.keys()) params.append("page", id);

  const current = new EventSource(`/api/collaboration/events?${params}`);
  source = current;
  let receivedBaseline = false;
  const failed = () => {
    if (source !== current) return;
    closeSource();
    notifyConnection(false);
    const delay = Math.min(maxRetryMs, retryMs * (1 + Math.random() / 2));
    retryMs = Math.min(maxRetryMs, retryMs * 2);
    reconnect = setTimeout(connect, delay);
  };
  const armWatchdog = (delay: number) => {
    clearTimeout(watchdog);
    watchdog = setTimeout(failed, delay);
  };
  armWatchdog(openTimeoutMs);
  current.onerror = failed;
  current.addEventListener("heartbeat", () => {
    if (source === current && receivedBaseline) armWatchdog(heartbeatTimeoutMs);
  });
  current.addEventListener("rotate", () => {
    if (source !== current) return;
    closeSource();
    scheduleConnection();
  });
  current.onmessage = ({ data }) => {
    if (source !== current) return;
    let message: unknown;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (
      !message ||
      typeof message !== "object" ||
      !("pageId" in message) ||
      !("revision" in message)
    )
      return;
    const { pageId, revision } = message;
    if (
      typeof pageId !== "string" ||
      typeof revision !== "number" ||
      !Number.isSafeInteger(revision) ||
      revision < 0
    )
      return;
    retryMs = initialRetryMs;
    receivedBaseline = true;
    armWatchdog(heartbeatTimeoutMs);
    notifyConnection(true);
    const update =
      "update" in message && typeof message.update === "string"
        ? message.update
        : undefined;
    const agentRevision =
      "agentRevision" in message && typeof message.agentRevision === "number"
        ? message.agentRevision
        : undefined;
    for (const listener of subscriptions.get(pageId) ?? [])
      listener.revision(revision, update, agentRevision);
  };
}

function scheduleConnection() {
  clearTimeout(reconnect);
  reconnect = setTimeout(connect, 0);
}

function suspend() {
  suspended = true;
  closeSource();
}

function resume() {
  suspended = false;
  scheduleConnection();
}

/** Share one notification stream among all mounted editors in this tab. */
export function subscribeCollaborationEvents(
  pageId: string,
  listener: Subscription,
) {
  if (typeof EventSource === "undefined") return () => {};
  if (!subscriptions.size) {
    document.addEventListener("visibilitychange", scheduleConnection);
    window.addEventListener("online", scheduleConnection);
    window.addEventListener("offline", scheduleConnection);
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", resume);
  }

  let listeners = subscriptions.get(pageId);
  if (!listeners) {
    listeners = new Set();
    subscriptions.set(pageId, listeners);
    scheduleConnection();
  }
  listeners.add(listener);
  listener.connection(connected);

  return () => {
    if (!listeners.delete(listener)) return;
    if (!listeners.size) {
      subscriptions.delete(pageId);
      scheduleConnection();
    }
    if (!subscriptions.size) {
      document.removeEventListener("visibilitychange", scheduleConnection);
      window.removeEventListener("online", scheduleConnection);
      window.removeEventListener("offline", scheduleConnection);
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("pageshow", resume);
      suspended = false;
      retryMs = initialRetryMs;
      closeSource();
      notifyConnection(false);
    }
  };
}
