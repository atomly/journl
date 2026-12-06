type Subscription = {
  revision(revision: number): void;
  connection(connected: boolean): void;
};

const subscriptions = new Map<string, Set<Subscription>>();
let source: EventSource | undefined;
let connected = false;
let reconnect: ReturnType<typeof setTimeout> | undefined;

function notifyConnection(next: boolean) {
  if (connected === next) return;
  connected = next;
  for (const listeners of subscriptions.values()) {
    for (const listener of listeners) listener.connection(next);
  }
}

function connect() {
  source?.close();
  source = undefined;
  notifyConnection(false);
  if (!subscriptions.size || document.hidden) return;
  const params = new URLSearchParams();
  for (const id of subscriptions.keys()) params.append("page", id);

  const current = new EventSource(`/api/collaboration/events?${params}`);
  source = current;
  current.onopen = () => {
    if (source === current) notifyConnection(true);
  };
  current.onerror = () => {
    if (source === current) notifyConnection(false);
  };
  current.onmessage = ({ data }) => {
    if (source !== current) return;
    let message: { pageId?: unknown; revision?: unknown };
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    const { pageId, revision } = message;
    if (typeof pageId !== "string" || typeof revision !== "number") return;
    for (const listener of subscriptions.get(pageId) ?? [])
      listener.revision(revision);
  };
}

function scheduleConnection() {
  clearTimeout(reconnect);
  reconnect = setTimeout(connect, 0);
}

/** Share one notification stream among all mounted editors in this tab. */
export function subscribeCollaborationEvents(
  pageId: string,
  listener: Subscription,
) {
  if (typeof EventSource === "undefined") return () => {};
  if (!subscriptions.size)
    document.addEventListener("visibilitychange", scheduleConnection);

  let listeners = subscriptions.get(pageId);
  if (!listeners) {
    listeners = new Set();
    subscriptions.set(pageId, listeners);
    scheduleConnection();
  }
  listeners.add(listener);
  listener.connection(connected);

  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      subscriptions.delete(pageId);
      scheduleConnection();
    }
    if (!subscriptions.size) {
      document.removeEventListener("visibilitychange", scheduleConnection);
      clearTimeout(reconnect);
      connect();
    }
  };
}
