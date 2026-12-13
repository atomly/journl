import type { useTRPC } from "~/trpc/react";

type TRPC = ReturnType<typeof useTRPC>;

export function journalTimelineOptions(trpc: TRPC) {
  return trpc.journal.getTimeline.infiniteQueryOptions(
    { limit: 7 },
    {
      getNextPageParam: ({ nextPage }) => nextPage ?? undefined,
      initialCursor: Date.now(),
    },
  );
}

export function journalEntriesOptions(trpc: TRPC) {
  return trpc.journal.getEntries.infiniteQueryOptions(
    { limit: 10 },
    {
      getNextPageParam: ({ nextPage }) => nextPage ?? undefined,
      initialCursor: null,
    },
  );
}
