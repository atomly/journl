import { setTimeout as wait } from "node:timers/promises";
import { and, eq, inArray } from "@acme/db";
import { db } from "@acme/db/client";
import { Page, PageCollaboration } from "@acme/db/schema";
import { z } from "zod/v4";
import { getSession } from "~/auth/server";
import { canEditPage } from "~/trpc/shared/page-access";

export const maxDuration = 60;

const pageIds = z.array(z.uuid()).min(1).max(64);
const revisionInterval = 400;
const streamLifetime = 50_000;
const heartbeatInterval = 12_000;

export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.user) return new Response(null, { status: 401 });

  const ids = pageIds.safeParse(
    new URL(request.url).searchParams.getAll("page"),
  );
  if (!ids.success) return new Response(null, { status: 400 });

  const userId = session.user.id;
  const encoder = new TextEncoder();
  const canceled = new AbortController();
  const signal = AbortSignal.any([
    request.signal,
    canceled.signal,
    AbortSignal.timeout(streamLifetime),
  ]);

  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      canceled.abort();
    },
    async start(controller) {
      const send = (frame: string) => controller.enqueue(encoder.encode(frame));
      const seen = new Map<string, number>();
      let heartbeat = Date.now();
      try {
        send("retry: 2000\n: connected\n\n");
        while (!signal.aborted) {
          const revisions = await db
            .select({ pageId: Page.id, revision: PageCollaboration.revision })
            .from(PageCollaboration)
            .innerJoin(Page, eq(Page.id, PageCollaboration.page_id))
            .where(and(inArray(Page.id, ids.data), canEditPage(userId)));
          if (signal.aborted) break;
          for (const row of revisions) {
            if (seen.get(row.pageId) === row.revision) continue;
            seen.set(row.pageId, row.revision);
            send(`data: ${JSON.stringify(row)}\n\n`);
          }
          if (Date.now() - heartbeat >= heartbeatInterval) {
            send(": heartbeat\n\n");
            heartbeat = Date.now();
          }
          await wait(revisionInterval, undefined, { signal });
        }
      } catch (error) {
        if (!signal.aborted) {
          controller.error(error);
          return;
        }
      }
      if (!canceled.signal.aborted) controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Cache-Control": "private, no-store, no-transform",
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}
