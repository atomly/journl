import type { QueryClient } from "@tanstack/react-query";
import type { useTRPC } from "~/trpc/react";

export function invalidateDocumentReferences(
  queryClient: QueryClient,
  trpc: ReturnType<typeof useTRPC>,
) {
  for (const queryKey of [
    trpc.references.getPreviews.queryKey(),
    trpc.references.getEmbedContent.queryKey(),
    trpc.references.listBacklinks.queryKey(),
    trpc.references.listOccurrences.queryKey(),
    trpc.references.queryNeighbors.queryKey(),
    trpc.references.getGraph.infiniteQueryKey(),
  ])
    void queryClient.invalidateQueries({ queryKey });
}
