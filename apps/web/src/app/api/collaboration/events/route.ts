import { z } from "zod/v4";
import { auth } from "~/auth/server";
import { streamDocumentEvents } from "~/documents/event-stream";

export const maxDuration = 60;

const zDocumentIds = z.array(z.uuid()).min(1).max(64);
const cacheHeaders = { "Cache-Control": "private, no-store, no-transform" };
const refuse = (status: number) =>
  new Response(null, { headers: cacheHeaders, status });

/** Server-sent events for the documents open in one browser tab. */
export async function GET(request: Request) {
  const readUserId = async () => {
    const session = await auth.api.getSession({
      headers: request.headers,
      // A revoked session must stop the stream before its cookie cache expires.
      query: { disableCookieCache: true },
    });
    return session?.user.id;
  };
  const userId = await readUserId();
  if (!userId) return refuse(401);

  const documentIds = zDocumentIds.safeParse(
    new URL(request.url).searchParams.getAll("document"),
  );
  if (!documentIds.success) return refuse(400);

  const stream = await streamDocumentEvents({
    documentIds: documentIds.data,
    isSignedIn: async () => (await readUserId()) === userId,
    signal: request.signal,
    userId,
  });
  if (typeof stream === "number") return refuse(stream);
  return new Response(stream, {
    headers: {
      ...cacheHeaders,
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}
