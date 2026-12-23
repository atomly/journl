import type { useTRPC } from "~/trpc/react";

// Include a small window of saved documents so the first visible rows
// can mount before their revision checks finish.
const FEED_PAGE_SIZE = 5;

type TRPC = ReturnType<typeof useTRPC>;

export function journalTimelineOptions(trpc: TRPC) {
  return trpc.journal.getTimeline.infiniteQueryOptions(
    { limit: FEED_PAGE_SIZE },
    {
      getNextPageParam: ({ nextPage }) => nextPage ?? undefined,
      initialCursor: 0,
    },
  );
}

export function journalEntriesOptions(trpc: TRPC) {
  return trpc.journal.getEntries.infiniteQueryOptions(
    { limit: FEED_PAGE_SIZE },
    {
      getNextPageParam: ({ nextPage }) => nextPage ?? undefined,
      initialCursor: null,
    },
  );
}
