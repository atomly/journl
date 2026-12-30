import {
  type DataTag,
  dehydrate,
  type FetchInfiniteQueryOptions,
  HydrationBoundary,
  type QueryKey,
} from "@tanstack/react-query";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "~/auth/server";
import type { ApiRouter } from "~/trpc";
import { apiRouter, createTRPCContext } from "~/trpc";
import { createQueryClient } from "./query-client";
import type { WorkspaceKeys } from "./react";

/**
 * This wraps the `createTRPCContext` helper and provides the required context for the tRPC API when
 * handling a tRPC call from a React Server Component.
 */
const createContext = cache(async (workspaceId?: string) => {
  const heads = new Headers(await headers());
  heads.set("x-trpc-source", "rsc");

  return createTRPCContext({
    auth,
    headers: heads,
    workspaceId,
  });
});

const getQueryClient = cache(createQueryClient);

/** Calls the API for data that belongs to the account. */
export const api = apiRouter.createCaller(() => createContext());

/** Calls the API in one workspace. */
export const workspaceApi = (workspaceId: string) =>
  apiRouter.createCaller(() => createContext(workspaceId));

/** Query options with the same keys as `useTRPC` in the given workspace. */
export const workspaceTRPC = (workspaceId: string) =>
  createTRPCOptionsProxy<ApiRouter, WorkspaceKeys>({
    ctx: () => createContext(workspaceId),
    keyPrefix: workspaceId,
    queryClient: getQueryClient,
    router: apiRouter,
  });

/** Query options with the same keys as `useAccountTRPC`. */
export const accountTRPC = createTRPCOptionsProxy<ApiRouter>({
  ctx: () => createContext(),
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

/**
 * Give a query the data that the server has just read for something else, and
 * return its key for `HydrateClient`. The browser then doesn't read it again.
 */
export function prefill<TData, TError>(
  queryKey: DataTag<QueryKey, TData, TError>,
  data: NoInfer<TData>,
) {
  getQueryClient().setQueryData<TData>(queryKey, data);
  return queryKey;
}

/** Start loading a query, and return its key for `HydrateClient`. */
export function prefetchInfinite<TData, TError, TKey extends QueryKey, TPage>(
  options: FetchInfiniteQueryOptions<TData, TError, TData, TKey, TPage>,
) {
  void getQueryClient().prefetchInfiniteQuery(options);
  return options.queryKey;
}
