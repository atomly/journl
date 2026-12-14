import {
  dehydrate,
  HydrationBoundary,
  type QueryKey,
} from "@tanstack/react-query";
import type { ResolverDef, TRPCQueryOptions } from "@trpc/tanstack-react-query";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "~/auth/server";
import type { ApiRouter } from "~/trpc";
import { apiRouter, createTRPCContext, embedderRouter } from "~/trpc";
import { createQueryClient } from "./query-client";

/**
 * This wraps the `createTRPCContext` helper and provides the required context for the tRPC API when
 * handling a tRPC call from a React Server Component.
 */
const createContext = cache(async () => {
  const heads = new Headers(await headers());
  heads.set("x-trpc-source", "rsc");

  return createTRPCContext({
    auth,
    headers: heads,
  });
});

const getQueryClient = cache(createQueryClient);

export const api = apiRouter.createCaller(createContext);

export const embedder = embedderRouter.createCaller(createContext);

export const trpc = createTRPCOptionsProxy<ApiRouter>({
  ctx: createContext,
  queryClient: getQueryClient,
  router: apiRouter,
});

export function HydrateClient(props: {
  children: React.ReactNode;
  queryKey: QueryKey;
}) {
  const client = getQueryClient();
  // Other route segments prefetch into the same request cache. Hydrating
  // their data here can replace their server markup before they mount.
  const selected = client.getQueryCache().find({ queryKey: props.queryKey });
  const state = dehydrate(client, {
    shouldDehydrateQuery: (query) =>
      query === selected && query.state.status !== "error",
  });
  return <HydrationBoundary state={state}>{props.children}</HydrationBoundary>;
}

export function prefetch<T extends ReturnType<TRPCQueryOptions<ResolverDef>>>(
  queryOptions: T,
) {
  const queryClient = getQueryClient();
  if (queryOptions.queryKey[1]?.type === "infinite") {
    // biome-ignore lint/suspicious/noExplicitAny: <any is good here>
    void queryClient.prefetchInfiniteQuery(queryOptions as any);
  } else {
    void queryClient.prefetchQuery(queryOptions);
  }
}
