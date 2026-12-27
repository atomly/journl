import { events } from "~/events/server";
import { listWorkspaces } from "~/model/workspace";
import { authenticatedProcedure, createTRPCRouter } from "../trpc";

export const eventsRouter = createTRPCRouter({
  /** What happens in every workspace of the account, from now on. */
  follow: authenticatedProcedure.subscription(({ ctx, signal }) => {
    const userId = ctx.session.user.id;
    return events.stream({
      signal: signal ?? new AbortController().signal,
      async topics() {
        const session = await ctx.authApi.getSession({
          headers: ctx.headers,
          // A revoked session must end the stream before its cookie expires.
          query: { disableCookieCache: true },
        });
        if (session?.user.id !== userId) return [];
        const workspaces = await listWorkspaces(ctx.db, userId);
        return workspaces.map(({ id }) => id);
      },
    });
  }),
});
