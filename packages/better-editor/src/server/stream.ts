import type { Saved } from "../collaboration/wire";
import type { Hub } from "./hub";

/** Common hosts stop a response after 60 seconds. Ask to reconnect before. */
const STREAM_LIFETIME_MS = 50_000;
/** Tell the browser the stream is alive. It reconnects after 30 silent seconds. */
const HEARTBEAT_INTERVAL_MS = 12_000;
/** A browser that falls further behind than this reads the edits itself. */
const MAX_WAITING_CHARACTERS = 48 * 1024;

/** Edits of one document that a browser has not received, oldest first. */
class WaitingEdits {
  private edits: Saved[] = [];

  add(edit: Saved) {
    this.edits.push(edit);
    const size = this.edits.reduce(
      (sum, { update = "" }) => sum + update.length,
      0,
    );
    // Without the edits before it, this one only says what the revision is.
    if (size > MAX_WAITING_CHARACTERS)
      this.edits = [{ ...edit, update: undefined }];
  }

  /**
   * @param last - Last revision the browser received.
   * @returns Every edit after `last`, or only the newest revision if one of
   *   them is missing. The browser then reads what it lacks.
   */
  after(last: number) {
    const edits = this.edits
      .filter(({ revision }) => revision > last)
      .sort((a, b) => a.revision - b.revision);
    const isComplete = edits.every(
      ({ revision, update }, index) => update && revision === last + 1 + index,
    );
    return isComplete ? edits : edits.slice(-1).map(withoutUpdate);
  }
}

const withoutUpdate = ({ update: _, ...saved }: Saved) => saved;

const frame = (events: readonly Saved[]) =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

/**
 * Stream the saves of a set of documents as server-sent events.
 *
 * The stream starts with the current revision of each document, so a browser
 * that reconnects learns what it missed, and reads that. After that it sends an
 * event per save, a `heartbeat` while idle, and `rotate` when it is about to
 * close normally. It also closes when `isAllowed` says no. The browser then
 * reads the document, and that request reports the actual reason.
 *
 * @param options.isAllowed - Whether this tab may still have the documents.
 *   Asked before anything is sent, and with no documents before a heartbeat.
 * @param options.readRevision - Undefined if this tab can't have the document.
 * @param options.signal - Aborts when the browser disconnects.
 * @returns The stream, or the HTTP status that explains why there is none.
 */
export async function streamSaves({
  documentIds: requested,
  hub,
  isAllowed,
  readRevision,
  signal: disconnect,
}: {
  documentIds: readonly string[];
  hub: Hub;
  isAllowed(documentIds: readonly string[]): Promise<boolean>;
  readRevision(documentId: string): Promise<number | undefined>;
  signal: AbortSignal;
}): Promise<ReadableStream<Uint8Array> | 404 | 503> {
  const documentIds = [...new Set(requested)];

  // Edits have a limit, so a slow browser cannot make this grow.
  let waiting = new Map<string, WaitingEdits>();
  /** Set while the stream waits for something to send. */
  let wake: (() => void) | undefined;
  const { missed, ready, unsubscribe } = hub.follow(documentIds, (saved) => {
    const edits = waiting.get(saved.documentId) ?? new WaitingEdits();
    edits.add(saved);
    waiting.set(saved.documentId, edits);
    wake?.();
  });
  const canceled = new AbortController();
  const disconnected = AbortSignal.any([disconnect, canceled.signal, missed]);
  const rotation = new AbortController();
  const signal = AbortSignal.any([disconnected, rotation.signal]);
  if (signal.aborted) {
    // The browser left before we subscribed.
    unsubscribe();
    return 503;
  }
  const end = setTimeout(() => rotation.abort(), STREAM_LIFETIME_MS);
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(end);
      unsubscribe();
    },
    { once: true },
  );

  /** Last revision sent, for each document that this tab can have. */
  const sent = new Map<string, number>();
  try {
    await Promise.race([ready, aborted(signal)]);
    if (signal.aborted) return 503;
    await Promise.all(
      documentIds.map(async (id) => {
        const revision = await readRevision(id);
        if (revision !== undefined) sent.set(id, revision);
      }),
    );
    if (signal.aborted) return 503;
    if (!sent.size) {
      canceled.abort();
      return 404;
    }
  } catch (error) {
    canceled.abort();
    console.error("Could not start a stream of saves", { error });
    return 503;
  }
  const baseline = [...sent].map(([documentId, revision]) => ({
    documentId,
    revision,
    type: "revision" as const,
  }));

  /** @returns Undefined if this tab may not have them any more. */
  async function takeEdits() {
    const edits = new Map([...waiting].filter(([id]) => sent.has(id)));
    waiting = new Map();
    if (!(await isAllowed([...edits.keys()]))) return;
    return [...edits].flatMap(([id, waited]) => {
      const last = sent.get(id) ?? -1;
      const events = waited.after(last);
      sent.set(id, events.at(-1)?.revision ?? last);
      return events;
    });
  }

  const encoder = new TextEncoder();
  let nextHeartbeat = Date.now() + HEARTBEAT_INTERVAL_MS;

  /** Wait for a save, for the end of the stream, or for the time to pass. */
  function nextSignal(maxMs: number) {
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", done);
        wake = undefined;
        resolve();
      };
      const timer = setTimeout(done, Math.max(0, maxMs));
      signal.addEventListener("abort", done);
      wake = done;
    });
  }

  /** Wait for something to send. Returns undefined when the stream should close. */
  async function nextChunk(): Promise<string | undefined> {
    while (!signal.aborted) {
      const isIdle = Date.now() >= nextHeartbeat;
      if (isIdle || waiting.size) {
        const events = await takeEdits();
        if (!events || signal.aborted) return;
        if (isIdle) nextHeartbeat = Date.now() + HEARTBEAT_INTERVAL_MS;
        if (events.length) return frame(events);
        if (isIdle) return "event: heartbeat\ndata: {}\n\n";
        continue;
      }
      await nextSignal(nextHeartbeat - Date.now());
    }
  }

  return new ReadableStream<Uint8Array>({
    cancel() {
      canceled.abort();
    },
    async pull(controller) {
      try {
        const chunk = await nextChunk();
        if (chunk) {
          controller.enqueue(encoder.encode(chunk));
          return;
        }
      } catch (error) {
        if (!signal.aborted) {
          canceled.abort();
          controller.error(error);
          return;
        }
      }
      if (canceled.signal.aborted) return;
      if (rotation.signal.aborted && !disconnected.aborted)
        controller.enqueue(encoder.encode("event: rotate\ndata: {}\n\n"));
      canceled.abort();
      controller.close();
    },
    start(controller) {
      controller.enqueue(encoder.encode(frame(baseline)));
    },
  });
}

const aborted = (signal: AbortSignal) =>
  new Promise<void>((resolve) =>
    signal.addEventListener("abort", () => resolve(), { once: true }),
  );
