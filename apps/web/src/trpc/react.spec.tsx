// @vitest-environment jsdom
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { initTRPC } from "@trpc/server";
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

test("queries never release a stream reader, which can deadlock WebKit pages", async () => {
  // https://bugs.webkit.org/show_bug.cgi?id=326046
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const t = initTRPC.create({ transformer: SuperJSON });
  const router = t.router({
    first: t.procedure.query(() => "one"),
    second: t.procedure.query(() => "two"),
  });
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    fetchRequestHandler({
      endpoint: "/api/trpc",
      req: new Request(input, init),
      router,
    }),
  );
  const releaseLock = vi.spyOn(
    ReadableStreamDefaultReader.prototype,
    "releaseLock",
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
    // The test router is not the app's router; call its paths untyped.
    const untyped = client as unknown as Record<
      string,
      { query: () => Promise<unknown> }
    >;
    await expect(
      Promise.all([untyped.first?.query(), untyped.second?.query()]),
    ).resolves.toEqual(["one", "two"]);
    expect(releaseLock).not.toHaveBeenCalled();
  } finally {
    await act(() => root.unmount());
    releaseLock.mockRestore();
    vi.unstubAllGlobals();
  }
});
