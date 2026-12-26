import { once } from "node:events";
import { and, eq, inArray } from "@acme/db";
import { db } from "@acme/db/client";
import { Document, DocumentCollaboration, Page } from "@acme/db/schema";
import { canEditDocument } from "./access";
import { subscribeToDocuments } from "./event-hub";
import type { DocumentEvent, DocumentEventType } from "./events";
import { readMentions } from "./mentions";
import type { DocumentSignal } from "./publish-event";

/** Close before the hosting platform's 60 second limit and ask the browser to reconnect. */
const STREAM_LIFETIME_MS = 50_000;
/** Tell the browser the stream is alive. It reconnects after 30 silent seconds. */
const HEARTBEAT_INTERVAL_MS = 12_000;
/** A browser that falls further behind than this reads the edits itself. */
const MAX_WAITING_CHARACTERS = 48 * 1024;

/** Thrown when a document was deleted or the user lost access to it. */
class DocumentUnavailable extends Error {}

const visible = (userId: string, documentIds: string[]) =>
  and(inArray(Document.id, documentIds), canEditDocument(userId));

function readRevisions(userId: string, documentIds: string[]) {
  return db
    .select({
      documentId: Document.id,
      revision: DocumentCollaboration.revision,
    })
    .from(DocumentCollaboration)
    .innerJoin(Document, eq(Document.id, DocumentCollaboration.document_id))
    .where(visible(userId, documentIds));
}

async function readTitles(
  userId: string,
  documentIds: string[],
): Promise<DocumentEvent[]> {
  const rows = await db
    .select({
      documentId: Document.id,
      title: Page.title,
      updatedAt: Page.updated_at,
    })
    .from(Page)
    .innerJoin(Document, eq(Document.id, Page.document_id))
    .where(visible(userId, documentIds));
  return rows.map((row) => ({ ...row, type: "title" }));
}

/** Edits of one document that a browser has not received, oldest first. */
class WaitingEdits {
  private edits: Extract<DocumentSignal, { type: "revision" }>[] = [];

  add(edit: Extract<DocumentSignal, { type: "revision" }>) {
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

const withoutUpdate = ({
  update: _,
  ...signal
}: Extract<DocumentSignal, { type: "revision" }>) => signal;

/**
 * Turn waiting edits into events, after checking that this person may still
 * see the documents.
 *
 * @param sent - Last revision sent per document. Updated by this function.
 */
async function readEdits(
  userId: string,
  waiting: ReadonlyMap<string, WaitingEdits>,
  sent: Map<string, number>,
): Promise<DocumentEvent[]> {
  const rows = await readRevisions(userId, [...waiting.keys()]);
  if (rows.length !== waiting.size) throw new DocumentUnavailable();
  return rows.flatMap(({ documentId }) => {
    const last = sent.get(documentId) ?? -1;
    const edits = waiting.get(documentId)?.after(last) ?? [];
    sent.set(documentId, edits.at(-1)?.revision ?? last);
    return edits;
  });
}

const frame = (events: readonly DocumentEvent[]) =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

/**
 * Stream what happens to a set of documents as server-sent events.
 *
 * The stream starts with the current revision, title and mentions of each
 * document, so a browser that reconnects learns what it missed. After that it
 * sends an event per change, a `heartbeat` while idle, and `rotate` when it is
 * about to close normally. It also closes when the session ends or a document
 * disappears. The browser then syncs, and that request reports the actual
 * reason.
 *
 * @param options.isSignedIn - Checked again before every event is read.
 * @param options.signal - Aborts when the browser disconnects.
 * @returns The stream, or the HTTP status that explains why there is none.
 */
export async function streamDocumentEvents(options: {
  userId: string;
  documentIds: string[];
  isSignedIn: () => Promise<boolean>;
  signal: AbortSignal;
}): Promise<ReadableStream<Uint8Array> | 404 | 503> {
  const { userId } = options;
  const documentIds = [...new Set(options.documentIds)];

  // Repeated signals collapse into one entry, and edits have a limit, so a slow
  // browser cannot make this grow.
  const pending = new Map<
    Exclude<DocumentEventType, "revision">,
    Set<string>
  >();
  let waiting = new Map<string, WaitingEdits>();
  const wake = new EventTarget();
  const { ready, lost, unsubscribe } = subscribeToDocuments(
    documentIds,
    (signal) => {
      const { documentId, type } = signal;
      if (type === "revision") {
        const edits = waiting.get(documentId) ?? new WaitingEdits();
        edits.add(signal);
        waiting.set(documentId, edits);
      } else
        pending.set(type, (pending.get(type) ?? new Set()).add(documentId));
      wake.dispatchEvent(new Event("signal"));
    },
  );
  const canceled = new AbortController();
  const disconnected = AbortSignal.any([options.signal, canceled.signal, lost]);
  const rotation = AbortSignal.timeout(STREAM_LIFETIME_MS);
  const signal = AbortSignal.any([disconnected, rotation]);
  signal.addEventListener("abort", unsubscribe, { once: true });
  if (signal.aborted) {
    // The browser left before we subscribed, so the listener above never runs.
    unsubscribe();
    return 503;
  }

  let baseline: DocumentEvent[];
  const sent = new Map<string, number>();
  try {
    await ready;
    const [revisions, titles, mentions] = await Promise.all([
      readRevisions(userId, documentIds),
      readTitles(userId, documentIds),
      readMentions(userId, documentIds),
    ]);
    if (signal.aborted) return 503;
    if (!revisions.length) {
      canceled.abort();
      return 404;
    }
    for (const row of revisions) sent.set(row.documentId, row.revision);
    baseline = [
      ...revisions.map(({ documentId, revision }) => ({
        documentId,
        revision,
        type: "revision" as const,
      })),
      ...titles,
      ...mentions,
    ];
  } catch (error) {
    canceled.abort();
    console.error("Could not start a document event stream", { error });
    return 503;
  }

  /** Read current data for every pending signal. Ignores documents the user cannot see. */
  async function readPending(): Promise<DocumentEvent[]> {
    const idsOf = (type: Exclude<DocumentEventType, "revision">) =>
      [...(pending.get(type) ?? [])].filter((id) => sent.has(id));
    const edits = new Map([...waiting].filter(([id]) => sent.has(id)));
    waiting = new Map();
    const titles = idsOf("title");
    const moved = idsOf("moved");
    const mentioning = idsOf("mentions");
    pending.clear();
    const [changed, renamed, mentions] = await Promise.all([
      edits.size ? readEdits(userId, edits, sent) : [],
      titles.length ? readTitles(userId, titles) : [],
      mentioning.length ? readMentions(userId, mentioning) : [],
    ]);
    return [
      ...changed,
      ...renamed,
      ...mentions,
      ...moved.map((documentId) => ({ documentId, type: "moved" as const })),
    ];
  }

  const encoder = new TextEncoder();
  let nextHeartbeat = Date.now() + HEARTBEAT_INTERVAL_MS;

  /** Wait for something to send. Returns undefined when the stream should close. */
  async function nextChunk(): Promise<string | undefined> {
    while (!signal.aborted) {
      const heartbeat = Date.now() >= nextHeartbeat;
      if (heartbeat || pending.size || waiting.size) {
        if (!(await options.isSignedIn()) || signal.aborted) return;
        const events = await readPending();
        if (signal.aborted) return;
        if (heartbeat) nextHeartbeat = Date.now() + HEARTBEAT_INTERVAL_MS;
        if (events.length) return frame(events);
        if (heartbeat) return "event: heartbeat\ndata: {}\n\n";
        continue;
      }
      await once(wake, "signal", {
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(Math.max(0, nextHeartbeat - Date.now())),
        ]),
      }).catch((error: unknown) => {
        // Both the heartbeat timer and a closed stream end the wait this way.
        if (!(error instanceof Error && error.name === "AbortError"))
          throw error;
      });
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
