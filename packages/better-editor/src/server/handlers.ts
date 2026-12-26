import { z } from "zod/v4";
import type { CurrentEvent } from "../collaboration/document-event";
import { DocumentError } from "../collaboration/document-transport";
import { PROBLEM_STATUS, zCaller, zRead, zWrite } from "../collaboration/wire";
import type { DocumentDefinition } from "../spec/types";
import type { AccountDocuments, DocumentRevisions } from "./document-server";
import type { EventHub } from "./event-hub";
import { streamDocumentEvents } from "./event-stream";

export type Handlers = {
  /** Streams what happens to the documents that are open in one tab. */
  GET(request: Request): Promise<Response>;
  /** Reads or saves one document. */
  POST(request: Request): Promise<Response>;
};

/** A tab with more open documents than this has to follow fewer. */
const MAX_FOLLOWED = 64;
const zFollowed = z.array(z.string().min(1)).min(1).max(MAX_FOLLOWED);

// `no-transform` stops proxies that collect a response to compress it.
const headers = { "Cache-Control": "private, no-store, no-transform" };
const refuse = (status: number) => new Response(null, { headers, status });

export function createHandlers<D extends DocumentDefinition>({
  authorize,
  documentsOf,
  events,
  follow,
  revisions,
  version,
}: {
  authorize(request: Request): Promise<string | undefined>;
  documentsOf(account: string): AccountDocuments<D>;
  events: readonly CurrentEvent[];
  follow: EventHub;
  revisions: DocumentRevisions;
  version: string;
}): Handlers {
  async function answer(
    action: string | undefined,
    body: unknown,
    account: string,
  ) {
    const caller = zCaller.safeParse(body);
    // A tab from before a deployment can send another format altogether.
    if (caller.data?.version !== version) throw new DocumentError("outdated");
    if (caller.data.account !== account) return refuse(401);
    const documents = documentsOf(account);
    if (action === "commit")
      return Response.json(await documents.commit(read(zWrite, body)), {
        headers,
      });
    if (action === "read") {
      const { documentId, stateVector } = read(zRead, body);
      return Response.json(await documents.read(documentId, stateVector), {
        headers,
      });
    }
    return refuse(404);
  }

  return {
    async GET(request) {
      const account = await authorize(request);
      if (account === undefined) return refuse(401);
      const { pathname, searchParams } = new URL(request.url);
      if (actionOf(pathname) !== "events") return refuse(404);
      const documentIds = zFollowed.safeParse(searchParams.getAll("document"));
      if (!documentIds.success) return refuse(400);
      const stream = await streamDocumentEvents({
        account,
        current: events,
        documentIds: documentIds.data,
        follow,
        isSignedIn: async () => (await authorize(request)) === account,
        revisions,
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
    async POST(request) {
      const account = await authorize(request);
      if (account === undefined) return refuse(401);
      const action = actionOf(new URL(request.url).pathname);
      try {
        return await answer(action, await bodyOf(request), account);
      } catch (error) {
        // Anything else is a defect. The framework reports it.
        if (!(error instanceof DocumentError)) throw error;
        const { reason } = error;
        return Response.json(
          { error: reason },
          { headers, status: PROBLEM_STATUS[reason] },
        );
      }
    },
  };
}

/** The last part of the address. Some hosts add a slash after it. */
const actionOf = (pathname: string) =>
  pathname.split("/").filter(Boolean).at(-1);

async function bodyOf(request: Request): Promise<unknown> {
  // Another site can send a form or plain text with this person's cookies, but
  // it cannot send JSON.
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    throw new DocumentError("refused");
  try {
    return await request.json();
  } catch (cause) {
    throw new DocumentError("refused", { cause });
  }
}

function read<Value>(schema: z.ZodType<Value>, body: unknown) {
  const { data, error } = schema.safeParse(body);
  if (error) throw new DocumentError("refused", { cause: error });
  return data;
}
