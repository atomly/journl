import type { JournalListEntry } from "~/trpc";

/**
 * The entries of the journal feed, newest first.
 *
 * The feed always starts with today, even before anything is written. The
 * server cannot add it, because it does not know the reader's time zone. For
 * the same reason it can send a day that the reader has not reached yet.
 */
export function listEntries(
  pages: readonly { timeline: JournalListEntry[] }[],
  today: string,
): JournalListEntry[] {
  const entries = pages
    .flatMap((page) => page.timeline)
    .filter((entry) => entry.date <= today);
  return entries.some((entry) => entry.date === today)
    ? entries
    : [{ date: today }, ...entries];
}

export type Feed = { pages: Array<{ timeline: JournalListEntry[] }> };

/**
 * Keep the date index for scrolling. The session registry owns recent snapshots.
 *
 * Returns the same feed when there is nothing to drop, so callers can skip the
 * cache update.
 */
export function releaseSnapshots<T extends Feed | undefined>(feed: T): T {
  if (!feed) return feed;
  const held = (page: Feed["pages"][number], index: number) =>
    index < feed.pages.length - 1 &&
    page.timeline.some((entry) => "initial" in entry && entry.initial);
  if (!feed.pages.some(held)) return feed;
  const pages = feed.pages.map((page, index) => {
    if (!held(page, index)) return page;
    return {
      ...page,
      timeline: page.timeline.map((entry) =>
        "initial" in entry && entry.initial
          ? { date: entry.date, document_id: entry.document_id }
          : entry,
      ),
    };
  });
  return { ...feed, pages };
}

/** Timeline already lists an empty date. Entries adds today on the first save. */
export function recordEntry(feed: Feed, entry: JournalListEntry) {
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
