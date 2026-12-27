import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { after, type NextRequest } from "next/server";
import { handler as corsHandler, setCorsHeaders } from "~/app/api/_cors/cors";
import { auth } from "~/auth/server";
import { apiRouter, createTRPCContext } from "~/trpc";

/** For the stream of `events.follow`. It ends itself before that. */
export const maxDuration = 60;

async function handler(req: NextRequest) {
  const response = await fetchRequestHandler({
    createContext: () =>
      createTRPCContext({
        afterResponse: after,
        auth: auth,
        headers: req.headers,
        workspaceId: req.headers.get("x-workspace-id") ?? undefined,
      }),
    endpoint: "/api/trpc",
    onError({ error, path }) {
      console.error(`>>> tRPC Error on '${path}'`, error);
    },
    req,
    router: apiRouter,
  });

  setCorsHeaders(response);
  return response;
}

export { corsHandler as OPTIONS, handler as GET, handler as POST };
