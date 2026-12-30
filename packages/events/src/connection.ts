import type { StreamMessage } from "./event";

/**
 * Open one stream of `events.stream`.
 *
 * @param on.end - Call it when the stream ended or could not be opened.
 * @returns A function that closes it.
 */
export type Connect = (on: {
  message(message: StreamMessage): void;
  end(): void;
}) => () => void;

/** First delay before the next attempt. It doubles after each failure. */
const FIRST_RETRY_MS = 500;
const MAX_RETRY_MS = 30_000;

type Stream = { close(): void; isReady: boolean };

/**
 * Keep one stream open while someone looks at the page.
 *
 * Streams overlap when one replaces another, so nothing is missed then.
 * `connected` is called when events start to arrive, at first and after a
 * pause, such as a hidden tab or a lost connection.
 */
export function keepConnected(
  connect: Connect,
  on: {
    event(event: Extract<StreamMessage, { type: "event" }>): void;
    connected(info: { isFirst: boolean }): void;
  },
) {
  /** The one that events come from. */
  let current: Stream | undefined;
  /** The one that will replace it. */
  let next: Stream | undefined;
  /** Something can have happened that nobody told this tab. */
  let hasGap = true;
  let isFirst = true;
  let isAway = false;
  let retryMs = FIRST_RETRY_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Two streams bring the same events while they overlap. */
  let heard = new Set<string>();

  function open() {
    clearTimeout(timer);
    const stream: Stream = { close: () => {}, isReady: false };
    // Closing one can call its `end`, which must see the new state.
    const previous = next;
    next = stream;
    previous?.close();
    const isOpen = () => stream === current || stream === next;
    const close = connect({
      end() {
        if (!isOpen()) return;
        if (stream === current) {
          current = undefined;
          hasGap = true;
        }
        if (stream === next) next = undefined;
        // A replacement that is still opening goes on.
        if (!next) retry();
      },
      message(message) {
        if (!isOpen()) return;
        if (message.type === "ready") ready(stream);
        else if (message.type === "rotate") {
          heard = new Set();
          if (stream === current) open();
        } else if (!heard.has(message.id)) {
          heard.add(message.id);
          on.event(message);
        }
      },
    });
    stream.close = close;
    // It can end before it says how to close it.
    if (!isOpen()) close();
  }

  function ready(stream: Stream) {
    // The browser reconnected it by itself.
    if (stream.isReady) hasGap = true;
    stream.isReady = true;
    retryMs = FIRST_RETRY_MS;
    if (stream === next) {
      const previous = current;
      current = stream;
      next = undefined;
      previous?.close();
    }
    if (!hasGap) return;
    hasGap = false;
    on.connected({ isFirst });
    isFirst = false;
  }

  function retry() {
    clearTimeout(timer);
    hasGap ||= !current;
    // Not all tabs at the same moment.
    timer = setTimeout(open, retryMs * (1 + Math.random() / 2));
    retryMs = Math.min(MAX_RETRY_MS, retryMs * 2);
  }

  function close() {
    clearTimeout(timer);
    hasGap = true;
    const streams = [current, next];
    current = undefined;
    next = undefined;
    for (const stream of streams) stream?.close();
  }

  function update() {
    if (isAway || document.hidden || !navigator.onLine) close();
    else if (!current && !next) open();
  }
  const leave = () => {
    isAway = true;
    update();
  };
  const comeBack = () => {
    isAway = false;
    update();
  };

  document.addEventListener("visibilitychange", update);
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", comeBack);
  update();
  return () => {
    document.removeEventListener("visibilitychange", update);
    window.removeEventListener("online", update);
    window.removeEventListener("offline", update);
    window.removeEventListener("pagehide", leave);
    window.removeEventListener("pageshow", comeBack);
    close();
  };
}
