import { setTimeout as wait } from "node:timers/promises";
import { and, eq, inArray } from "@acme/db";
import { db } from "@acme/db/client";
import { Page, PageCollaboration } from "@acme/db/schema";
import { z } from "zod/v4";
import { auth } from "~/auth/server";
import { canEditPage } from "~/trpc/shared/page-access";

export const maxDuration = 60;

const pageIds = z.array(z.uuid()).min(1).max(64);
const activeInterval = 400;
const idleInterval = 1250;
const activeWindow = 15_000;
const streamLifetime = 50_000;
const heartbeatInterval = 12_000;
const cacheHeaders = { "Cache-Control": "private, no-store, no-transform" };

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
  const initial = await readRevisions([...new Set(ids.data)]);
  if (!initial.length)
    return new Response(null, { headers: cacheHeaders, status: 404 });

  const authorizedIds = initial.map(({ pageId }) => pageId);
  const seen = new Map(
    initial.map(({ pageId, revision }) => [pageId, revision]),
  );
  const frame = (rows: typeof initial) =>
    rows.map((row) => `data: ${JSON.stringify(row)}\n\n`).join("");
  const encoder = new TextEncoder();
  const canceled = new AbortController();
  const signal = AbortSignal.any([
    request.signal,
    canceled.signal,
    AbortSignal.timeout(streamLifetime),
  ]);

  let lastChange = Date.now();
  let heartbeat = lastChange;
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      canceled.abort();
    },
    async pull(controller) {
      try {
        // Pull waits for demand. Each frame holds only the newest revision per page.
        while (!signal.aborted) {
          const interval =
            Date.now() - lastChange < activeWindow
              ? activeInterval
              : idleInterval;
          await wait(interval, undefined, { signal });

          const now = Date.now();
          const sendHeartbeat = now - heartbeat >= heartbeatInterval;
          if (sendHeartbeat) {
            const activeSession = await readSession();
            if (activeSession?.user.id !== userId) break;
            heartbeat = now;
          }

          const revisions = await readRevisions(authorizedIds);
          if (signal.aborted || !revisions.length) break;
          const currentIds = new Set(revisions.map(({ pageId }) => pageId));
          for (const pageId of seen.keys()) {
            if (!currentIds.has(pageId)) seen.delete(pageId);
          }
          const changed = revisions.filter(({ pageId, revision }) => {
            if (seen.get(pageId) === revision) return false;
            seen.set(pageId, revision);
            return true;
          });
          if (changed.length) {
            lastChange = now;
            controller.enqueue(encoder.encode(frame(changed)));
            return;
          }
          if (sendHeartbeat) {
            controller.enqueue(encoder.encode(": heartbeat\n\n"));
            return;
          }
        }
      } catch (error) {
        if (!signal.aborted) {
          controller.error(error);
          return;
        }
      }
      if (!canceled.signal.aborted) controller.close();
    },
    start(controller) {
      controller.enqueue(encoder.encode(`retry: 2000\n\n${frame(initial)}`));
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
