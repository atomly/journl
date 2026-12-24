import type { useTRPC } from "~/trpc/react";

type TRPC = ReturnType<typeof useTRPC>;

/** The journal around a date, or around today when there is no date. */
export function journalFeedOptions(trpc: TRPC, around: string | null) {
  return trpc.journal.getFeed.infiniteQueryOptions(
    { around },
    {
      getNextPageParam: ({ older }) => (older ? { before: older } : undefined),
      getPreviousPageParam: ({ newer }) =>
        newer ? { after: newer } : undefined,
    },
  );
}
