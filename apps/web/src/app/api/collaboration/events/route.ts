import { once } from "node:events";
import { diffCollaborationSnapshots } from "@acme/better-editor/engine/collaboration";
import { and, eq, inArray, isNotNull, sql } from "@acme/db";
import { db, listenForNotifications } from "@acme/db/client";
import {
  JournalCollaboration,
  JournalCollaborationCommit,
  Page,
  PageCollaboration,
  PageCollaborationCommit,
} from "@acme/db/schema";
import { z } from "zod/v4";
import { auth } from "~/auth/server";
import { canEditPage } from "~/trpc/shared/page-access";
import { pageRevisionChannel } from "~/trpc/shared/page-revisions";

export const maxDuration = 60;

const pageIds = z
  .array(
    z.union([
      z.uuid(),
      z
        .string()
        .startsWith("journal:")
        .refine((id) => z.uuid().safeParse(id.slice(8)).success),
    ]),
  )
  .min(1)
  .max(64);
const streamLifetime = 50_000;
const heartbeatInterval = 12_000;
const maxUpdateBytes = 48 * 1024;
const cacheHeaders = { "Cache-Control": "private, no-store, no-transform" };

type RevisionListener = (pageId: string) => void;
const listeners = new Map<string, Set<RevisionListener>>();
let listening: ReturnType<typeof listenForNotifications> | undefined;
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
  const pageScope = (ids: string[]) =>
    and(inArray(Page.id, ids), canEditPage(userId));
  const pageRevisions = (ids: string[]) =>
    db
      .select({ pageId: Page.id, revision: PageCollaboration.revision })
      .from(PageCollaboration)
      .innerJoin(Page, eq(Page.id, PageCollaboration.page_id))
      .where(pageScope(ids));
  const previousState = db
    .select({ state: PageCollaborationCommit.previous_state })
    .from(PageCollaborationCommit)
    .where(
      and(
        eq(PageCollaborationCommit.page_id, PageCollaboration.page_id),
        eq(PageCollaborationCommit.revision, PageCollaboration.revision),
        isNotNull(PageCollaborationCommit.previous_state),
      ),
    )
    .limit(1);
  const pageChanges = (ids: string[]) =>
    db
      .select({
        guardedRevision: sql<number>`greatest(${PageCollaboration.agent_revision}, ${PageCollaboration.structure_revision})`,
        pageId: Page.id,
        previous: sql<string | null>`(${previousState})`,
        revision: PageCollaboration.revision,
        snapshot: PageCollaboration.state,
      })
      .from(PageCollaboration)
      .innerJoin(Page, eq(Page.id, PageCollaboration.page_id))
      .where(pageScope(ids));
  const journalScope = (keys: string[]) =>
    and(
      eq(JournalCollaboration.user_id, userId),
      inArray(JournalCollaboration.id, keys),
    );
  const journalKey = sql<string>`'journal:' || ${JournalCollaboration.id}`;
  function readByKind<T>(
    keys: string[],
    pages: (ids: string[]) => PromiseLike<T[]>,
    journals: (ids: string[]) => PromiseLike<T[]>,
  ): Promise<T[]> {
    const pageKeys = keys.filter((key) => !key.startsWith("journal:"));
    const journalKeys = keys
      .filter((key) => key.startsWith("journal:"))
      .map((key) => key.slice(8));
    return Promise.all([
      pageKeys.length ? pages(pageKeys) : [],
      journalKeys.length ? journals(journalKeys) : [],
    ]).then(([p, j]) => [...p, ...j]);
  }
  const readRevisions = (keys: string[]) =>
    readByKind(keys, pageRevisions, (ids) =>
      db
        .select({ pageId: journalKey, revision: JournalCollaboration.revision })
        .from(JournalCollaboration)
        .where(journalScope(ids)),
    );
  const readChanges = (keys: string[]) =>
    readByKind(keys, pageChanges, (ids) =>
      db
        .select({
          guardedRevision: sql<number>`greatest(${JournalCollaboration.agent_revision}, ${JournalCollaboration.structure_revision})`,
          pageId: journalKey,
          previous: JournalCollaborationCommit.previous_state,
          revision: JournalCollaboration.revision,
          snapshot: JournalCollaboration.state,
        })
        .from(JournalCollaboration)
        .leftJoin(
          JournalCollaborationCommit,
          and(
            eq(JournalCollaborationCommit.session_id, JournalCollaboration.id),
            eq(
              JournalCollaborationCommit.revision,
              JournalCollaboration.revision,
            ),
          ),
        )
        .where(journalScope(ids)),
    );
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
  const frame = (rows: Array<(typeof initial)[number] & { update?: string }>) =>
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
          if (sendHeartbeat || pending.size) {
            const activeSession = await readSession();
            if (signal.aborted || activeSession?.user.id !== userId) break;
            if (sendHeartbeat) heartbeat = now + heartbeatInterval;
          }

          if (pending.size) {
            const idsToRead = [...pending].filter((id) => seen.has(id));
            pending.clear();
            if (idsToRead.length) {
              const revisions = await readChanges(idsToRead);
              if (signal.aborted) break;
              if (revisions.length !== idsToRead.length) break;
              const changed = revisions.flatMap(
                ({ pageId, revision, previous, snapshot, guardedRevision }) => {
                  const last = seen.get(pageId);
                  if (last === revision) return [];
                  seen.set(pageId, revision);
                  let update: string | undefined;
                  if (last === revision - 1 && previous) {
                    try {
                      const delta = diffCollaborationSnapshots(
                        Buffer.from(previous, "base64"),
                        Buffer.from(snapshot, "base64"),
                      );
                      if (delta.byteLength <= maxUpdateBytes)
                        update = Buffer.from(delta).toString("base64");
                    } catch {
                      // The revision still lets the client recover through sync.
                    }
                  }
                  return [{ guardedRevision, pageId, revision, update }];
                },
              );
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
