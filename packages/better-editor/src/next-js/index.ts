import type { z } from "zod/v4";
import { DocumentError } from "../collaboration/document-transport";
import { zCaller, zFollowed, zRead, zWrite } from "../collaboration/wire";
import { type EditorServer, requests } from "../server/editor-server";
import { streamSaves } from "../server/stream";
import type { DocumentDefinition } from "../spec/types";

// `no-transform` stops proxies that collect a response to compress it.
const headers = { "Cache-Control": "private, no-store, no-transform" };
const refuse = (status: number) => new Response(null, { headers, status });

/**
 * The two handlers that the browser talks to.
 *
 * @example
 * ```ts
 * // app/api/editor/[...all]/route.ts
 * export const { GET, POST } = toNextJsHandler(editorServer, {
 *   async createContext({ headers }) {
 *     const user = await getUser(headers);
 *     return user ? { user } : new Response("Sign in first", { status: 401 });
 *   },
 * });
 * ```
 */
export function toNextJsHandler<D extends DocumentDefinition, Context>(
  editor: EditorServer<D, Context>,
  {
    createContext,
  }: {
    /**
     * Runs for every request. A `Response` is sent back as it is.
     *
     * The live connection of a tab is a GET request. This runs again before it
     * sends anything, so don't answer that from a cache.
     */
    createContext(request: Request): Promise<Context | Response>;
  },
) {
  const { authorize, commit, hub, read, version } = editor[requests];

  /** Reads or saves one document. */
  async function answer(request: Request, context: Context) {
    const body = await bodyOf(request);
    if (parse(zCaller, body).version !== version)
      throw new DocumentError("outdated");
    switch (actionOf(request)) {
      case "read": {
        const { documentId, known } = parse(zRead, body);
        return read(documentId, context, known);
      }
      case "save": {
        const { documentId, ...write } = parse(zWrite, body);
        return commit(documentId, context, write);
      }
      // The tab is from another version of the app.
      default:
        throw new DocumentError("outdated");
    }
  }

  return {
    /** Streams what is saved to one tab. */
    async GET(request: Request) {
      const context = await createContext(request);
      if (context instanceof Response) return context;
      const { searchParams } = new URL(request.url);
      const followed = zFollowed.safeParse(searchParams.getAll("document"));
      if (actionOf(request) !== "changes") return refuse(426);
      if (!followed.success) return refuse(422);
      const stream = await streamSaves({
        documentIds: followed.data,
        hub,
        async isAllowed(ids) {
          const now = await createContext(request);
          if (now instanceof Response) return false;
          const answers = await Promise.all(
            ids.map((id) => authorize(id, now)),
          );
          return answers.every(Boolean);
        },
        async readRevision(id) {
          try {
            return (await read(id, context)).revision;
          } catch (error) {
            // The others can still be followed.
            if (!(error instanceof DocumentError)) throw error;
          }
        },
        signal: request.signal,
      });
      if (typeof stream === "number") return refuse(stream);
      return new Response(stream, {
        headers: {
          ...headers,
          "Content-Type": "text/event-stream; charset=utf-8",
          "X-Accel-Buffering": "no",
        },
      });
    },
    async POST(request: Request) {
      const context = await createContext(request);
      if (context instanceof Response) return context;
      try {
        return Response.json(await answer(request, context), { headers });
      } catch (error) {
        // Anything else is a defect. The framework reports it.
        if (!(error instanceof DocumentError)) throw error;
        const { reason, status } = error;
        return Response.json({ error: reason }, { headers, status });
      }
    },
  };
}

/** The last part of the address. Some hosts add a slash after it. */
const actionOf = ({ url }: Request) =>
  new URL(url).pathname.split("/").filter(Boolean).at(-1);

async function bodyOf(request: Request): Promise<unknown> {
  // Another site can send a form or plain text with the cookies of this one, but
  // it cannot send JSON.
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    throw new DocumentError("refused");
  try {
    return await request.json();
  } catch (cause) {
    throw new DocumentError("refused", { cause });
  }
}

function parse<Value>(schema: z.ZodType<Value>, body: unknown) {
  const { data, error } = schema.safeParse(body);
  if (error) throw new DocumentError("refused", { cause: error });
  return data;
}
