"use client";

import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, loggerLink } from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import { useState } from "react";
import SuperJSON from "superjson";
import { env } from "~/env";
import type { ApiRouter } from "~/trpc";
import { OWNER_HEADER } from "./owner-header";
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

export const { useTRPC, useTRPCClient, TRPCProvider } =
  createTRPCContext<ApiRouter>();

/**
 * @param props.owner - The user the page was rendered for. The server refuses
 *   calls once someone else has signed in. Read once, like `onUnauthorized`.
 * @param props.onUnauthorized - A call failed because nobody is signed in.
 *   Read once, when the provider mounts.
 */
export function TRPCReactProvider(props: {
  children: React.ReactNode;
  onUnauthorized?: () => void;
  owner?: string;
}) {
  const queryClient = getQueryClient(props.owner);

  const [trpcClient] = useState(() =>
    createTRPCClient<ApiRouter>({
      links: [
        loggerLink({
          enabled: (op) =>
            env.NODE_ENV === "development" ||
            (op.direction === "down" && op.result instanceof Error),
        }),
        ...(props.onUnauthorized
          ? [unauthorizedLink(props.onUnauthorized)]
          : []),
        // Read batches as plain JSON. The streaming link releases a stream
        // reader for every result, and WebKit can deadlock the page when a
        // garbage collection starts inside releaseLock():
        // https://bugs.webkit.org/show_bug.cgi?id=326046
        httpBatchLink({
          headers() {
            const headers = new Headers();
            headers.set("x-trpc-source", "nextjs-react");
            if (props.owner) headers.set(OWNER_HEADER, props.owner);
            return headers;
          },
          transformer: SuperJSON,
          url: `${typeof window === "undefined" ? env.SERVER_URL : window.location.origin}/api/trpc`,
        }),
      ],
    }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        {props.children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}
