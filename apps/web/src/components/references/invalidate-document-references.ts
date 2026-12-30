import type { QueryClient } from "@tanstack/react-query";
import type { useTRPC } from "~/trpc/react";

/**
 * Read again what notes say about each other.
 *
 * @param documentIds - The notes that changed. Only their own previews and
 *   content are read again. Without it, those of all notes and websites are.
 */
export function invalidateDocumentReferences(
  queryClient: QueryClient,
  trpc: ReturnType<typeof useTRPC>,
  documentIds?: Iterable<string>,
) {
  const { getEmbedContent, getPreviews } = trpc.references;
  // A key also matches the longer ones, such as those of blocks in the note.
  const shown = documentIds
    ? [...documentIds].flatMap((documentId) => [
        getPreviews.queryKey({ targets: [{ documentId, kind: "document" }] }),
        getEmbedContent.queryKey({ targets: [{ documentId }] }),
      ])
    : [getPreviews.queryKey(), getEmbedContent.queryKey()];
  for (const queryKey of [
    ...shown,
    trpc.references.listBacklinks.queryKey(),
    trpc.references.listOccurrences.queryKey(),
    trpc.references.queryNeighbors.queryKey(),
    trpc.references.getGraph.infiniteQueryKey(),
  ])
    void queryClient.invalidateQueries({ queryKey });
}
