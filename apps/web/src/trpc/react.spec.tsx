// @vitest-environment jsdom
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import type { TRPCClient } from "@trpc/client";
import { type AnyTRPCRouter, initTRPC } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { act } from "react";
import { createRoot } from "react-dom/client";
import SuperJSON from "superjson";
import { expect, test, vi } from "vitest";
import { TRPCReactProvider, useTRPCClient } from "./react";

vi.mock("~/env", () => ({ env: { NODE_ENV: "test" } }));

test("navigation keeps the owner's cache; account changes discard private cached Library rows", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.createElement("div"));
  let current!: QueryClient;
  function ReadCache() {
    current = useQueryClient();
    return null;
  }
  const render = async (owner: string) => {
    await act(() =>
      root.render(
        <TRPCReactProvider owner={owner}>
          <ReadCache />
        </TRPCReactProvider>,
      ),
    );
  };
  try {
    await render("alice");
    const alice = current;
    current.setQueryData(["tree", "children"], ["alice-private-folder"]);
    await render("alice");
    expect(current).toBe(alice);
    await render("bob");
    expect(current).not.toBe(alice);
    expect(current.getQueryData(["tree", "children"])).toBeUndefined();
    await render("alice");
    expect(current.getQueryData(["tree", "children"])).toBeUndefined();
  } finally {
    await act(() => root.unmount());
    current.clear();
    vi.unstubAllGlobals();
  }
});

const t = initTRPC.create({ transformer: SuperJSON });

/** Run the app's tRPC client against a small router instead of the app's. */
async function withClient<TRouter extends AnyTRPCRouter>(
  router: TRouter,
  run: (client: TRPCClient<TRouter>) => Promise<void>,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    fetchRequestHandler({
      createContext: () => ({}),
      endpoint: "/api/trpc",
      req: new Request(input, init),
      router,
    }),
  );
  const root = createRoot(document.createElement("div"));
  let client!: ReturnType<typeof useTRPCClient>;
  function ReadClient() {
    client = useTRPCClient();
    return null;
  }
  try {
    await act(() =>
      root.render(
        <TRPCReactProvider owner="alice">
          <ReadClient />
        </TRPCReactProvider>,
      ),
    );
    await run(client as unknown as TRPCClient<TRouter>);
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
}

test("queries never release a stream reader, which can freeze WebKit pages", async () => {
  // https://github.com/atomly/journl/issues/594
  const releaseLock = vi.spyOn(
    ReadableStreamDefaultReader.prototype,
    "releaseLock",
  );
  const router = t.router({
    first: t.procedure.query(() => "one"),
    second: t.procedure.query(() => "two"),
  });
  try {
    await withClient(router, async (client) => {
      await expect(
        Promise.all([client.first.query(), client.second.query()]),
      ).resolves.toEqual(["one", "two"]);
    });
    expect(releaseLock).not.toHaveBeenCalled();
  } finally {
    releaseLock.mockRestore();
  }
});

test("a document opens without waiting for a chat that starts at the same time", async () => {
  let finish!: (threadId: string) => void;
  const thread = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const router = t.router({
    chat: t.router({ create: t.procedure.mutation(() => thread) }),
    journal: t.router({ open: t.procedure.mutation(() => "opened") }),
  });
  await withClient(router, async (client) => {
    const chat = client.chat.create.mutate();
    await expect(client.journal.open.mutate()).resolves.toBe("opened");
    finish("thread");
    await expect(chat).resolves.toBe("thread");
  });
});
