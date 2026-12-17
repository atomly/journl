import { once } from "node:events";
import { diffCollaborationSnapshots } from "@acme/better-editor/engine/collaboration";
import { and, eq, inArray } from "@acme/db";
import { db } from "@acme/db/client";
import {
  Document,
  DocumentCollaboration,
  DocumentCommit,
  Page,
} from "@acme/db/schema";
import { canEditDocument } from "./access";
import { subscribeToDocuments } from "./event-hub";
import type { DocumentEvent, DocumentEventType } from "./events";

/** Close before the hosting platform's 60 second limit and ask the browser to reconnect. */
const STREAM_LIFETIME_MS = 50_000;
/** Tell the browser the stream is alive. It reconnects after 30 silent seconds. */
const HEARTBEAT_INTERVAL_MS = 12_000;
/** Larger updates are left for the browser to fetch through `document.sync`. */
const MAX_UPDATE_BYTES = 48 * 1024;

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

/**
 * Read the latest revision of each document, skipping those already sent.
 *
 * @param sent - Last revision sent per document. Updated by this function. When
 *   the browser is exactly one revision behind, the event carries the edit.
 *   Otherwise it only carries the number, and the browser syncs.
 */
async function readNewRevisions(
  userId: string,
  documentIds: string[],
  sent: Map<string, number>,
): Promise<DocumentEvent[]> {
  const rows = await db
    .select({
      documentId: Document.id,
      guardedRevision: DocumentCollaboration.structure_revision,
      previous: DocumentCommit.previous_state,
      revision: DocumentCollaboration.revision,
      state: DocumentCollaboration.state,
    })
    .from(DocumentCollaboration)
    .innerJoin(Document, eq(Document.id, DocumentCollaboration.document_id))
    .leftJoin(
      DocumentCommit,
      and(
        eq(DocumentCommit.document_id, DocumentCollaboration.document_id),
        eq(DocumentCommit.revision, DocumentCollaboration.revision),
      ),
    )
    .where(visible(userId, documentIds));
  if (rows.length !== documentIds.length) throw new DocumentUnavailable();
  return rows.flatMap(({ previous, state, ...cursor }) => {
    const last = sent.get(cursor.documentId);
    if (last === cursor.revision) return [];
    sent.set(cursor.documentId, cursor.revision);
    const update =
      last === cursor.revision - 1 && previous
        ? smallUpdate(previous, state)
        : undefined;
    return [{ ...cursor, type: "revision" as const, update }];
  });
}

/** The edit between two saved states, if it is small enough to stream. */
function smallUpdate(previous: string, state: string) {
  try {
    const update = diffCollaborationSnapshots(
      Buffer.from(previous, "base64"),
      Buffer.from(state, "base64"),
    );
    if (update.byteLength <= MAX_UPDATE_BYTES)
      return Buffer.from(update).toString("base64");
  } catch {
    // The revision number is enough for the browser to sync.
  }
}

const frame = (events: readonly DocumentEvent[]) =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

/**
 * Stream what happens to a set of documents as server-sent events.
 *
 * The stream starts with the current revision and title of each document, so a
 * browser that reconnects learns what it missed. After that it sends an event
 * per change, a `heartbeat` while idle, and `rotate` when it is about to close
 * normally. It also closes when the session ends or a document disappears. The
 * browser then syncs, and that request reports the actual reason.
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

  // Repeated signals collapse into one entry, so a slow browser cannot make
  // this grow. Whatever is read later is always the latest state.
  const pending = new Map<DocumentEventType, Set<string>>();
  const wake = new EventTarget();
  const { ready, lost, unsubscribe } = subscribeToDocuments(
    documentIds,
    ({ type, documentId }) => {
      const ids = pending.get(type) ?? new Set();
      pending.set(type, ids.add(documentId));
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
    const [revisions, titles] = await Promise.all([
      readRevisions(userId, documentIds),
      readTitles(userId, documentIds),
    ]);
    if (signal.aborted) return 503;
    if (!revisions.length) {
      canceled.abort();
      return 404;
    }
    for (const row of revisions) sent.set(row.documentId, row.revision);
    baseline = [
      ...revisions.map((row) => ({ ...row, type: "revision" as const })),
      ...titles,
    ];
  } catch (error) {
    canceled.abort();
    console.error("Could not start a document event stream", { error });
    return 503;
  }

  /** Read current data for every pending signal. Ignores documents the user cannot see. */
  async function readPending(): Promise<DocumentEvent[]> {
    const idsOf = (type: DocumentEventType) =>
      [...(pending.get(type) ?? [])].filter((id) => sent.has(id));
    const revisions = idsOf("revision");
    const titles = idsOf("title");
    const moved = idsOf("moved");
    pending.clear();
    const [changed, renamed] = await Promise.all([
      revisions.length ? readNewRevisions(userId, revisions, sent) : [],
      titles.length ? readTitles(userId, titles) : [],
    ]);
    return [
      ...changed,
      ...renamed,
      ...moved.map((documentId) => ({ documentId, type: "moved" as const })),
    ];
  }

  const encoder = new TextEncoder();
  let nextHeartbeat = Date.now() + HEARTBEAT_INTERVAL_MS;

  /** Wait for something to send. Returns undefined when the stream should close. */
  async function nextChunk(): Promise<string | undefined> {
    while (!signal.aborted) {
      const heartbeat = Date.now() >= nextHeartbeat;
      if (heartbeat || pending.size) {
        if (!(await options.isSignedIn()) || signal.aborted) return;
        const events = pending.size ? await readPending() : [];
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
