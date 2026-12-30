/**
 * YOU PROBABLY DON'T NEED TO EDIT THIS FILE, UNLESS:
 * 1. You want to modify request context (see Part 1)
 * 2. You want to create a new middleware or type of procedure (see Part 3)
 *
 * tl;dr - this is where all the tRPC server stuff is created and plugged in.
 * The pieces you will need to use are documented accordingly near the end
 */

import type { Auth } from "@acme/auth";
import { db } from "@acme/db/client";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError, z } from "zod/v4";
import { env } from "~/env";
import { requireWorkspace } from "~/model/workspace";
import { checkUsageQuota } from "~/usage/guards";

/**
 * 1. CONTEXT
 *
 * This section defines the "contexts" that are available in the backend API.
 *
 * These allow you to access things when processing a request, like the database, the session, etc.
 *
 * This helper generates the "internals" for a tRPC context. The API handler and RSC clients each
 * wrap this and provides the required context.
 *
 * @see https://trpc.io/docs/server/context
 */

export type TRPCContext = {
  /** The workspace that the request is about. See `workspaceProcedure`. */
  workspaceId?: string;
  authApi: Auth["api"];
  db: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];
  session: Awaited<ReturnType<Auth["api"]["getSession"]>>;
  headers: Headers;
  afterResponse?: (task: () => Promise<void>) => void;
};

export const createTRPCContext = async (opts: {
  headers: Headers;
  auth: Auth;
  afterResponse?: TRPCContext["afterResponse"];
  workspaceId?: string;
}): Promise<TRPCContext> => {
  const authApi = opts.auth.api;
  const session = await authApi.getSession({
    headers: opts.headers,
  });
  return {
    afterResponse: opts.afterResponse,
    authApi,
    db,
    headers: opts.headers,
    session,
    workspaceId: opts.workspaceId,
  };
};
/**
 * 2. INITIALIZATION
 *
 * This is where the trpc api is initialized, connecting the context and
 * transformer
 */
const t = initTRPC.context<typeof createTRPCContext>().create({
  errorFormatter: ({ shape, error, type }) => ({
    ...shape,
    data: {
      ...shape.data,
      // The app and its API are deployed together. Only a tab from before a
      // deployment asks for a procedure that is gone, and it has to reload.
      ...(error.code === "NOT_FOUND" &&
        type === "unknown" && { code: "PRECONDITION_FAILED" as const }),
      zodError:
        error.cause instanceof ZodError ? z.flattenError(error.cause) : null,
    },
  }),
  // A stream that is silent for this long is dead, and the browser opens it again.
  sse: {
    client: { reconnectAfterInactivityMs: 30_000 },
    ping: { enabled: true, intervalMs: 12_000 },
  },
  transformer: superjson,
});

/**
 * 3. ROUTER & PROCEDURE (THE IMPORTANT BIT)
 *
 * These are the pieces you use to build your tRPC API. You should import these
 * a lot in the /src/trpc/procedures folder
 */

/**
 * This is how you create new routers and subrouters in your tRPC API
 * @see https://trpc.io/docs/router
 */
export const createTRPCRouter = t.router;

/**
 * Middleware for timing procedure execution and adding an artificial delay in development.
 *
 * You can remove this if you don't like it, but it can help catch unwanted waterfalls by simulating
 * network latency that would occur in production but not in local development.
 */
const timingMiddleware = t.middleware(async ({ next, path }) => {
  const start = Date.now();

  if (t._config.isDev) {
    // artificial delay in dev 100-200ms
    const waitMs = Math.floor(Math.random() * 100) + 100;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  const result = await next();

  if (env.NODE_ENV === "development") {
    const end = Date.now();
    console.debug(`[TRPC] ${path} took ${end - start}ms to execute`);
  }

  return result;
});

/**
 * Public (unauthed) procedure
 *
 * This is the base piece you use to build new queries and mutations on your
 * tRPC API. It does not guarantee that a user querying is authorized, but you
 * can still access user session data if they are logged in
 */
export const publicProcedure = t.procedure.use(timingMiddleware);

/**
 * For what belongs to a person, such as billing, the list of workspaces and
 * conversations, and for saving edits to a document. It checks that somebody is
 * signed in: `ctx.session.user`.
 *
 * @see https://trpc.io/docs/procedures
 */
export const authenticatedProcedure = t.procedure
  .use(timingMiddleware)
  .use(({ ctx, next }) => {
    if (!ctx.session?.user) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }
    return next({
      ctx: {
        // infers the `session` as non-nullable
        session: { ...ctx.session, user: ctx.session.user },
      },
    });
  });

/**
 * For anything that stores or finds writing. The request names a workspace, and
 * this checks that the person belongs to it: `ctx.workspaceId`.
 */
export const workspaceProcedure = authenticatedProcedure.use(
  async ({ ctx, next }) => {
    const named = z.uuid().safeParse(ctx.workspaceId);
    if (!named.success)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "This request needs a workspace.",
      });
    const workspaceId = await requireWorkspace(
      ctx.db,
      ctx.session.user.id,
      named.data,
    );
    return next({ ctx: { workspaceId } });
  },
);

/**
 * Usage middleware for user quota enforcement.
 */
export const usageGuard = t.middleware(async ({ ctx, next }) => {
  if (!ctx.session?.user) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }

  await checkUsageQuota({
    db: ctx.db,
    onUsageLimitExceeded: () => {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "AI usage quota exceeded for current period",
      });
    },
    userId: ctx.session.user.id,
  });

  return next();
});
