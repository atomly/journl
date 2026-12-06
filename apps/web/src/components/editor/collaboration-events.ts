type Subscription = {
  revision(revision: number): void;
  connection(connected: boolean): void;
};

const subscriptions = new Map<string, Set<Subscription>>();
let source: EventSource | undefined;
let connected = false;
let suspended = false;
let reconnect: ReturnType<typeof setTimeout> | undefined;

function notifyConnection(next: boolean) {
  if (connected === next) return;
  connected = next;
  for (const listeners of subscriptions.values()) {
    for (const listener of listeners) listener.connection(next);
  }
}

function closeSource() {
  clearTimeout(reconnect);
  source?.close();
  source = undefined;
}

function connect() {
  closeSource();
  notifyConnection(false);
  if (!subscriptions.size || suspended || document.hidden) return;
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
    for (const listener of subscriptions.get(pageId) ?? [])
      listener.revision(revision);
  };
}

function scheduleConnection() {
  clearTimeout(reconnect);
  reconnect = setTimeout(connect, 0);
}

function suspend() {
  suspended = true;
  // Avoid starting a fallback read in the departing document.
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
    listeners.delete(listener);
    if (!listeners.size) {
      subscriptions.delete(pageId);
      scheduleConnection();
    }
    if (!subscriptions.size) {
      document.removeEventListener("visibilitychange", scheduleConnection);
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("pageshow", resume);
      suspended = false;
      closeSource();
      notifyConnection(false);
    }
  };
}
