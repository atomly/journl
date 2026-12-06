import { once } from "node:events";
import { and, eq, inArray } from "@acme/db";
import { db, listenForNotifications } from "@acme/db/client";
import { Page, PageCollaboration } from "@acme/db/schema";
import { z } from "zod/v4";
import { auth } from "~/auth/server";
import { canEditPage } from "~/trpc/shared/page-access";
import { pageRevisionChannel } from "~/trpc/shared/page-revisions";

export const maxDuration = 60;

const pageIds = z.array(z.uuid()).min(1).max(64);
const streamLifetime = 50_000;
const heartbeatInterval = 12_000;
const cacheHeaders = { "Cache-Control": "private, no-store, no-transform" };

type RevisionListener = (pageId: string) => void;
const listeners = new Map<string, Set<RevisionListener>>();
let listening: ReturnType<typeof listenForNotifications>;
let listenerConnection = new AbortController();

function startListener() {
  if (listening) return listening;
  const connection = listenerConnection;
  listening = listenForNotifications(
    pageRevisionChannel,
    (id) => {
      for (const listener of listeners.get(id) ?? []) listener(id);
    },
    () => {
      if (listenerConnection !== connection) return;
      listening = undefined;
      listenerConnection = new AbortController();
      connection.abort();
    },
  );
  return listening;
}

export async function GET(request: Request) {
  const readSession = () =>
    auth.api.getSession({
      headers: request.headers,
      query: { disableCookieCache: true },
    });
  const session = await readSession();
  if (!session?.user)
    return new Response(null, { headers: cacheHeaders, status: 401 });

  const ids = pageIds.safeParse(
    new URL(request.url).searchParams.getAll("page"),
  );
  if (!ids.success)
    return new Response(null, { headers: cacheHeaders, status: 400 });

  const userId = session.user.id;
  const readRevisions = (ids: string[]) =>
    db
      .select({ pageId: Page.id, revision: PageCollaboration.revision })
      .from(PageCollaboration)
      .innerJoin(Page, eq(Page.id, PageCollaboration.page_id))
      .where(and(inArray(Page.id, ids), canEditPage(userId)));
  const subscribedIds = [...new Set(ids.data)];
  const pending = new Set<string>();
  const wake = new EventTarget();
  const queueRevision = (pageId: string) => {
    pending.add(pageId);
    wake.dispatchEvent(new Event("revision"));
  };
  const unsubscribe = () => {
    for (const id of subscribedIds) {
      const subscribers = listeners.get(id);
      if (subscribers?.delete(queueRevision) && !subscribers.size)
        listeners.delete(id);
    }
  };
  const canceled = new AbortController();
  const disconnected = AbortSignal.any([
    request.signal,
    canceled.signal,
    listenerConnection.signal,
  ]);
  const rotation = AbortSignal.timeout(streamLifetime);
  const signal = AbortSignal.any([disconnected, rotation]);
  if (signal.aborted)
    return new Response(null, { headers: cacheHeaders, status: 503 });
  signal.addEventListener("abort", unsubscribe, { once: true });
  for (const id of subscribedIds) {
    let subscribers = listeners.get(id);
    if (!subscribers) {
      subscribers = new Set();
      listeners.set(id, subscribers);
    }
    subscribers.add(queueRevision);
  }

  // Establish LISTEN before reading the baseline so commits cannot fall in between.
  try {
    const ready = startListener();
    if (!ready) {
      canceled.abort();
      return new Response(null, { headers: cacheHeaders, status: 503 });
    }
    await ready;
  } catch {
    canceled.abort();
    return new Response(null, { headers: cacheHeaders, status: 503 });
  }
  const initial = await readRevisions(subscribedIds).catch((error: unknown) => {
    canceled.abort();
    throw error;
  });
  if (!initial.length || signal.aborted) {
    canceled.abort();
    return new Response(null, {
      headers: cacheHeaders,
      status: initial.length ? 503 : 404,
    });
  }

  const seen = new Map(
    initial.map(({ pageId, revision }) => [pageId, revision]),
  );
  const frame = (rows: typeof initial) =>
    rows.map((row) => `data: ${JSON.stringify(row)}\n\n`).join("");
  const encoder = new TextEncoder();
  let heartbeat = Date.now() + heartbeatInterval;
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      canceled.abort();
    },
    async pull(controller) {
      try {
        // Bound the buffer to one pending wake per page, even for a slow consumer.
        while (!signal.aborted) {
          const now = Date.now();
          const sendHeartbeat = now >= heartbeat;
          if (sendHeartbeat) {
            const activeSession = await readSession();
            if (signal.aborted || activeSession?.user.id !== userId) break;
            heartbeat = now + heartbeatInterval;
          }

          if (pending.size) {
            const idsToRead = [...pending].filter((id) => seen.has(id));
            pending.clear();
            if (idsToRead.length) {
              const revisions = await readRevisions(idsToRead);
              if (signal.aborted) break;
              if (revisions.length !== idsToRead.length) break;
              const changed = revisions.filter(({ pageId, revision }) => {
                if (seen.get(pageId) === revision) return false;
                seen.set(pageId, revision);
                return true;
              });
              if (changed.length) {
                controller.enqueue(encoder.encode(frame(changed)));
                return;
              }
            }
          }
          if (sendHeartbeat) {
            controller.enqueue(
              encoder.encode("event: heartbeat\ndata: {}\n\n"),
            );
            return;
          }
          if (pending.size) continue;
          await once(wake, "revision", {
            signal: AbortSignal.any([
              signal,
              AbortSignal.timeout(Math.max(0, heartbeat - Date.now())),
            ]),
          }).catch((error: unknown) => {
            if (!(error instanceof Error) || error.name !== "AbortError")
              throw error;
          });
        }
      } catch (error) {
        if (!signal.aborted) {
          unsubscribe();
          controller.error(error);
          return;
        }
      }
      unsubscribe();
      if (rotation.aborted && !disconnected.aborted)
        controller.enqueue(encoder.encode("event: rotate\ndata: {}\n\n"));
      if (!canceled.signal.aborted) controller.close();
    },
    start(controller) {
      controller.enqueue(encoder.encode(frame(initial)));
    },
  });

  return new Response(stream, {
    headers: {
      ...cacheHeaders,
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}
