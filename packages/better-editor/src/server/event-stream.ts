import type { CurrentEvent } from "../collaboration/document-event";
import type { DocumentRevisions } from "./document-server";
import type { EventHub } from "./event-hub";
import { isSaved, type SavedSignal } from "./signals";

/** Common hosts stop a response after 60 seconds. Ask to reconnect before. */
const STREAM_LIFETIME_MS = 50_000;
/** Tell the browser the stream is alive. It reconnects after 30 silent seconds. */
const HEARTBEAT_INTERVAL_MS = 12_000;
/** A browser that falls further behind than this reads the edits itself. */
const MAX_WAITING_CHARACTERS = 48 * 1024;

/** Thrown when a document was deleted or the user lost access to it. */
class DocumentUnavailable extends Error {}

/** What a browser receives. */
type StreamedEvent = { documentId: string; type: string };

/** Edits of one document that a browser has not received, oldest first. */
class WaitingEdits {
  private edits: SavedSignal[] = [];

  add(edit: SavedSignal) {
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
    const complete = edits.every(
      ({ revision, update }, index) => update && revision === last + 1 + index,
    );
    return complete ? edits : edits.slice(-1).map(withoutUpdate);
  }
}

const withoutUpdate = ({ update: _, ...signal }: SavedSignal) => signal;

const frame = (events: readonly StreamedEvent[]) =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

/**
 * Stream what happens to a set of documents as server-sent events.
 *
 * The stream starts with the current revision of each document and the current
 * value of the events that have one, so a browser that reconnects learns what
 * it missed. After that it sends an event per change, a `heartbeat` while idle,
 * and `rotate` when it is about to close normally. It also closes when the
 * session ends or a document disappears. The browser then reads the document,
 * and that request reports the actual reason.
 *
 * @param options.isSignedIn - Checked again before every event is read.
 * @param options.signal - Aborts when the browser disconnects.
 * @returns The stream, or the HTTP status that explains why there is none.
 */
export async function streamDocumentEvents({
  account,
  current,
  documentIds: requested,
  follow,
  isSignedIn,
  revisions,
  signal: disconnect,
}: {
  account: string;
  documentIds: readonly string[];
  isSignedIn: () => Promise<boolean>;
  signal: AbortSignal;
  follow: EventHub;
  revisions: DocumentRevisions;
  /** Events with a value that is read for each reader. */
  current: readonly CurrentEvent[];
}): Promise<ReadableStream<Uint8Array> | 404 | 503> {
  const documentIds = [...new Set(requested)];

  // Repeated signals collapse into one entry, and edits have a limit, so a slow
  // browser cannot make this grow.
  const pending = new Map<string, Set<string>>();
  let waiting = new Map<string, WaitingEdits>();
  /** Set while the stream waits for something to send. */
  let wake: (() => void) | undefined;
  const { ready, lost, unsubscribe } = follow(
    documentIds,
    (signal, documentId) => {
      const { type } = signal;
      if (isSaved(signal)) {
        const edits = waiting.get(documentId) ?? new WaitingEdits();
        edits.add(signal);
        waiting.set(documentId, edits);
      } else
        pending.set(type, (pending.get(type) ?? new Set()).add(documentId));
      wake?.();
    },
  );
  const canceled = new AbortController();
  const disconnected = AbortSignal.any([disconnect, canceled.signal, lost]);
  const rotation = AbortSignal.timeout(STREAM_LIFETIME_MS);
  const signal = AbortSignal.any([disconnected, rotation]);
  signal.addEventListener("abort", unsubscribe, { once: true });
  if (signal.aborted) {
    // The browser left before we subscribed, so the listener above never runs.
    unsubscribe();
    return 503;
  }

  let baseline: StreamedEvent[];
  /** Last revision sent, for each document that this account may see. */
  const sent = new Map<string, number>();
  try {
    await ready;
    const [saved, values] = await Promise.all([
      revisions(documentIds, account),
      Promise.all(current.map((event) => readCurrent(event, documentIds))),
    ]);
    if (signal.aborted) return 503;
    if (!saved.length) {
      canceled.abort();
      return 404;
    }
    for (const row of saved) sent.set(row.documentId, row.revision);
    baseline = [
      ...saved.map(({ documentId, revision }) => ({
        documentId,
        revision,
        type: "revision",
      })),
      ...values.flat().filter(({ documentId }) => sent.has(documentId)),
    ];
  } catch (error) {
    canceled.abort();
    console.error("Could not start a document event stream", { error });
    return 503;
  }

  async function readCurrent(
    { read, type }: CurrentEvent,
    ids: readonly string[],
  ): Promise<StreamedEvent[]> {
    return (await read(ids, account)).map((value) => ({ ...value, type }));
  }

  /**
   * Turn waiting edits into events, after checking that this account may still
   * see the documents.
   */
  async function readEdits(edits: ReadonlyMap<string, WaitingEdits>) {
    const rows = await revisions([...edits.keys()], account);
    if (rows.length !== edits.size) throw new DocumentUnavailable();
    return rows.flatMap(({ documentId }) => {
      const last = sent.get(documentId) ?? -1;
      const missed = edits.get(documentId)?.after(last) ?? [];
      sent.set(documentId, missed.at(-1)?.revision ?? last);
      return missed;
    });
  }

  /** Read what every pending signal means now. */
  async function readPending(): Promise<StreamedEvent[]> {
    const edits = new Map([...waiting].filter(([id]) => sent.has(id)));
    const announced = [...pending].map(([type, ids]) => ({
      ids: [...ids].filter((id) => sent.has(id)),
      type,
    }));
    waiting = new Map();
    pending.clear();
    const [saved, ...others] = await Promise.all([
      edits.size ? readEdits(edits) : [],
      ...announced.map(({ ids, type }) => {
        const event = current.find((it) => it.type === type);
        if (event && ids.length) return readCurrent(event, ids);
        return ids.map((documentId) => ({ documentId, type }));
      }),
    ]);
    return [...saved, ...others.flat()];
  }

  const encoder = new TextEncoder();
  let nextHeartbeat = Date.now() + HEARTBEAT_INTERVAL_MS;

  /** Wait for a change, for the end of the stream, or for the time to pass. */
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
      const heartbeat = Date.now() >= nextHeartbeat;
      if (heartbeat || pending.size || waiting.size) {
        if (!(await isSignedIn()) || signal.aborted) return;
        const events = await readPending();
        if (signal.aborted) return;
        if (heartbeat) nextHeartbeat = Date.now() + HEARTBEAT_INTERVAL_MS;
        if (events.length) return frame(events);
        if (heartbeat) return "event: heartbeat\ndata: {}\n\n";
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
        if (!signal.aborted && !(error instanceof DocumentUnavailable)) {
          canceled.abort();
          controller.error(error);
          return;
        }
      }
      if (canceled.signal.aborted) return;
      if (rotation.aborted && !disconnected.aborted)
        controller.enqueue(encoder.encode("event: rotate\ndata: {}\n\n"));
      canceled.abort();
      controller.close();
    },
    start(controller) {
      controller.enqueue(encoder.encode(frame(baseline)));
    },
  });
}
