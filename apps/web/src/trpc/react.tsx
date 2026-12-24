"use client";

import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, loggerLink } from "@trpc/client";
import {
  createTRPCContext,
  createTRPCOptionsProxy,
} from "@trpc/tanstack-react-query";
import { useMemo } from "react";
import SuperJSON from "superjson";
import { env } from "~/env";
import type { ApiRouter } from "~/trpc";
import { createQueryClient } from "./query-client";
import { unauthorizedLink } from "./unauthorized-link";

let clientQueryClientSingleton:
  | { owner?: string; client: QueryClient }
  | undefined;
const getQueryClient = (owner?: string) => {
  if (typeof window === "undefined") {
    // Server: always make a new query client
    return createQueryClient();
  }
  if (
    !clientQueryClientSingleton ||
    clientQueryClientSingleton.owner !== owner
  ) {
    // Keep one cache through navigation, replacing it when the authenticated owner changes.
    clientQueryClientSingleton = { client: createQueryClient(), owner };
  }
  return clientQueryClientSingleton.client;
};

/** Query keys start with the workspace, so each one has its own cached data. */
export type WorkspaceKeys = { keyPrefix: true };

export const { useTRPC, useTRPCClient, TRPCProvider } = createTRPCContext<
  ApiRouter,
  WorkspaceKeys
>();

/** Like `useTRPC`, for data that belongs to the account and not to a workspace. */
export function useAccountTRPC() {
  const client = useTRPCClient();
  const queryClient = useQueryClient();
  return useMemo(
    () => createTRPCOptionsProxy<ApiRouter>({ client, queryClient }),
    [client, queryClient],
  );
}

/**
 * @param options.onUnauthorized - A call failed because nobody is signed in.
 * @param options.workspaceId - Where calls work. Without it, they work in the
 *   workspace used last.
 */
export function createApiClient(options: {
  onUnauthorized?: () => void;
  workspaceId?: string;
}) {
  return createTRPCClient<ApiRouter>({
    links: [
      loggerLink({
        enabled: (op) =>
          env.NODE_ENV === "development" ||
          (op.direction === "down" && op.result instanceof Error),
      }),
      ...(options.onUnauthorized
        ? [unauthorizedLink(options.onUnauthorized)]
        : []),
      // Read batches as plain JSON. The streaming link releases a stream
      // reader for every result, and WebKit can deadlock the page when a
      // garbage collection starts inside releaseLock():
      // https://bugs.webkit.org/show_bug.cgi?id=326046
      httpBatchLink({
        headers() {
          const headers = new Headers();
          headers.set("x-trpc-source", "nextjs-react");
          if (options.workspaceId)
            headers.set("x-workspace-id", options.workspaceId);
          return headers;
        },
        transformer: SuperJSON,
        url: `${typeof window === "undefined" ? env.SERVER_URL : window.location.origin}/api/trpc`,
      }),
    ],
  });
}

/**
 * @param props.onUnauthorized - A call failed because nobody is signed in.
 *   Read once, when the provider mounts.
 */
export function TRPCReactProvider(props: {
  children: React.ReactNode;
  onUnauthorized?: () => void;
  owner?: string;
  workspaceId?: string;
}) {
  const queryClient = getQueryClient(props.owner);

  const { onUnauthorized, workspaceId } = props;
  const trpcClient = useMemo(
    () => createApiClient({ onUnauthorized, workspaceId }),
    [onUnauthorized, workspaceId],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider
        keyPrefix={workspaceId ?? ""}
        trpcClient={trpcClient}
        queryClient={queryClient}
      >
        {props.children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}
