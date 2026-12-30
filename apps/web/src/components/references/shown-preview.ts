import type { KnownPreview, ReferenceTarget } from "@acme/references";
import type { QueryClient } from "@tanstack/react-query";
import type { useTRPC } from "~/trpc/react";

/**
 * Where the preview that a reference shows is kept, which can be just the
 * name. Others, such as Explore, read `getPreviews` and expect a whole preview
 * there. This key starts with that one, so both are invalidated together.
 */
export const shownPreviewKey = (
  trpc: ReturnType<typeof useTRPC>,
  target: ReferenceTarget,
) =>
  [
    ...trpc.references.getPreviews.queryKey({ targets: [target] }),
    "shown",
  ] as const;

/** Let references to a note or website start with what is known about it. */
export function keepPreview(
  queryClient: QueryClient,
  trpc: ReturnType<typeof useTRPC>,
  target: ReferenceTarget,
  { preview, readAt }: KnownPreview,
) {
  queryClient.setQueryData(
    shownPreviewKey(trpc, target),
    { items: [{ preview, target }] },
    { updatedAt: readAt },
  );
}
