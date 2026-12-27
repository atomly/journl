"use client";

import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import {
  createTRPCClient,
  httpBatchLink,
  httpSubscriptionLink,
  loggerLink,
  splitLink,
} from "@trpc/client";
import {
  createTRPCContext,
  createTRPCOptionsProxy,
} from "@trpc/tanstack-react-query";
import { createContext, useCallback, useContext, useMemo } from "react";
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

const WorkspaceClient = createContext<
  ((workspaceId: string) => ReturnType<typeof createApiClient>) | null
>(null);

/** Calls the API in any workspace. */
export function useWorkspaceClient() {
  const clientFor = useContext(WorkspaceClient);
  if (!clientFor)
    throw new Error("Another workspace needs a TRPCReactProvider");
  return clientFor;
}

/** Like `useTRPC`, for a workspace other than the one on screen. */
export function useWorkspaceTRPC() {
  const clientFor = useWorkspaceClient();
  const queryClient = useQueryClient();
  return useCallback(
    (workspaceId: string) =>
      createTRPCOptionsProxy<ApiRouter, WorkspaceKeys>({
        client: clientFor(workspaceId),
        keyPrefix: workspaceId,
        queryClient,
      }),
    [clientFor, queryClient],
  );
}

/** Makes `useTRPC` inside of it work in a workspace. */
export function WorkspaceTRPCProvider({
  children,
  workspaceId,
}: {
  children: React.ReactNode;
  workspaceId: string;
}) {
  const clientFor = useWorkspaceClient();
  return (
    <TRPCProvider
      keyPrefix={workspaceId}
      trpcClient={clientFor(workspaceId)}
      queryClient={useQueryClient()}
    >
      {children}
    </TRPCProvider>
  );
}

/**
 * A request names one workspace, so each workspace has its own client, and its
 * requests share batches.
 */
function createClients(onUnauthorized?: () => void) {
  const clients = new Map<
    string | undefined,
    ReturnType<typeof createApiClient>
  >();
  return (workspaceId?: string) => {
    const client =
      clients.get(workspaceId) ??
      createApiClient({ onUnauthorized, workspaceId });
    clients.set(workspaceId, client);
    return client;
  };
}

/**
 * @param options.onUnauthorized - A call failed because nobody is signed in.
 * @param options.workspaceId - Where calls work. Without it, only calls about the
 *   account and public pages work.
 */
export function createApiClient(options: {
  onUnauthorized?: () => void;
  workspaceId?: string;
}) {
  const url = `${typeof window === "undefined" ? env.SERVER_URL : window.location.origin}/api/trpc`;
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
      splitLink({
        condition: ({ type }) => type === "subscription",
        // Read batches as plain JSON. The streaming link releases a stream
        // reader for every result, and WebKit can deadlock the page when a
        // garbage collection starts inside releaseLock():
        // https://bugs.webkit.org/show_bug.cgi?id=326046
        false: httpBatchLink({
          headers() {
            const headers = new Headers();
            headers.set("x-trpc-source", "nextjs-react");
            if (options.workspaceId)
              headers.set("x-workspace-id", options.workspaceId);
            return headers;
          },
          transformer: SuperJSON,
          url,
        }),
        true: httpSubscriptionLink({ transformer: SuperJSON, url }),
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
}) {
  const queryClient = getQueryClient(props.owner);

  const { onUnauthorized } = props;
  const clientFor = useMemo(
    () => createClients(onUnauthorized),
    [onUnauthorized],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider
        keyPrefix=""
        trpcClient={clientFor()}
        queryClient={queryClient}
      >
        <WorkspaceClient value={clientFor}>{props.children}</WorkspaceClient>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
