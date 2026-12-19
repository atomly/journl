import {
  dehydrate,
  type FetchInfiniteQueryOptions,
  HydrationBoundary,
  type QueryKey,
} from "@tanstack/react-query";
import type { ResolverDef, TRPCQueryOptions } from "@trpc/tanstack-react-query";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "~/auth/server";
import { isRecord } from "~/lib/is-record";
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

type QueryOptions = ReturnType<TRPCQueryOptions<ResolverDef>>;

/** tRPC marks the key of an infinite query, but not the type of its options. */
function isInfiniteQuery(
  options: QueryOptions | FetchInfiniteQueryOptions,
): options is FetchInfiniteQueryOptions {
  const details = options.queryKey[1];
  return isRecord(details) && details.type === "infinite";
}

export function prefetch<T extends QueryOptions>(queryOptions: T) {
  const queryClient = getQueryClient();
  if (isInfiniteQuery(queryOptions)) {
    void queryClient.prefetchInfiniteQuery<unknown>(queryOptions);
  } else {
    void queryClient.prefetchQuery(queryOptions);
  }
}
