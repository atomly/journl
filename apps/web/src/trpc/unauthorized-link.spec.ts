import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import SuperJSON from "superjson";
import { expect, test, vi } from "vitest";
import type { ApiRouter } from "~/trpc";
import { unauthorizedLink } from "./unauthorized-link";

const t = initTRPC.create({ transformer: SuperJSON });
const router = t.router({
  broken: t.procedure.query(() => {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  }),
  fine: t.procedure.query(() => "fine"),
  forbidden: t.procedure.query(() => {
    throw new TRPCError({ code: "FORBIDDEN" });
  }),
  signedOut: t.procedure.query(() => {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }),
});

function createClient(onUnauthorized: () => void, isOffline = false) {
  const client = createTRPCClient<ApiRouter>({
    links: [
      unauthorizedLink(onUnauthorized),
      httpBatchLink({
        fetch: (input, init) =>
          isOffline
            ? Promise.reject(new TypeError("Failed to fetch"))
            : fetchRequestHandler({
                endpoint: "/api/trpc",
                req: new Request(input, init as RequestInit),
                router,
              }),
        transformer: SuperJSON,
        url: "https://journl.test/api/trpc",
      }),
    ],
  });
  // The test router is not the app's router; call its paths untyped.
  return client as unknown as Record<
    keyof typeof router._def.procedures,
    { query: () => Promise<unknown> }
  >;
}

test("reports a missing session and still passes the error on", async () => {
  const onUnauthorized = vi.fn();
  const client = createClient(onUnauthorized);
  await expect(client.signedOut.query()).rejects.toMatchObject({
    data: { code: "UNAUTHORIZED" },
  });
  expect(onUnauthorized).toHaveBeenCalledOnce();
});

test("does not report answers, other server errors or network failures", async () => {
  const onUnauthorized = vi.fn();
  const client = createClient(onUnauthorized);
  await expect(client.fine.query()).resolves.toBe("fine");
  await expect(client.forbidden.query()).rejects.toThrow();
  await expect(client.broken.query()).rejects.toThrow();
  await expect(createClient(onUnauthorized, true).fine.query()).rejects.toThrow(
    "Failed to fetch",
  );
  expect(onUnauthorized).not.toHaveBeenCalled();
});
