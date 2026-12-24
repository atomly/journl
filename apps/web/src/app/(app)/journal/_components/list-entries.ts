import type { JournalRow } from "~/trpc";

type FeedPage = {
  timeline: JournalRow[];
  /** Days that can be today for the reader. Only the first page has them. */
  upcoming?: JournalRow[];
};
export type Feed = { pages: FeedPage[] };

/**
 * The entries of the journal feed, newest first.
 *
 * The feed always starts with today, even before anything is written. The
 * server does not know the reader's time zone. So it sends the days that can
 * be today, and it can send one that the reader has not reached yet.
 */
export function listEntries(
  pages: readonly FeedPage[],
  today: string,
): JournalRow[] {
  const entries = pages
    .flatMap((page) => page.timeline)
    .filter((entry) => entry.date <= today);
  if (entries.some((entry) => entry.date === today)) return entries;
  const upcoming = pages.flatMap((page) => page.upcoming ?? []);
  return [
    upcoming.find((entry) => entry.date === today) ?? { date: today },
    ...entries,
  ];
}

/** Timeline already lists an empty date. Entries adds today on the first save. */
export function recordEntry(feed: Feed, entry: JournalRow) {
  const pages = [...feed.pages];
  const index = pages.findIndex((page) =>
    page.timeline.some((row) => row.date === entry.date),
  );
  const target = Math.max(index, 0);
  const page = pages[target];
  if (!page) return feed;
  pages[target] = {
    ...page,
    timeline:
      index < 0
        ? [entry, ...page.timeline]
        : page.timeline.map((row) => (row.date === entry.date ? entry : row)),
  };
  return { ...feed, pages };
}
