import { addDays } from "~/lib/local-date";
import type { JournalFeedPage, JournalListEntry } from "~/trpc";

/** The loaded part of the journal, newest first. */
export type JournalFeed = { pages: JournalFeedPage[] };

export type JournalRow =
  | { type: "day"; key: string; entry: JournalListEntry }
  /** Days without writing, folded into one line. */
  | { type: "gap"; key: string; from: string; to: string; days: number };

/** Whether the feed has loaded everything that was written around a date. */
export function covers(feed: JournalFeed | undefined, date: string) {
  const newer = feed?.pages[0]?.newer;
  const older = feed?.pages.at(-1)?.older;
  if (newer === undefined || older === undefined) return false;
  return (newer === null || date <= newer) && (older === null || date >= older);
}

/**
 * The rows of the journal, newest first.
 *
 * Days with writing show in full. `open` days, such as today and a day someone
 * picked, also show while they are empty. The days between fold into one line.
 *
 * @param options.until - Leave out later days.
 */
export function journalRows(
  feed: JournalFeed,
  { open, until }: { open: Iterable<string>; until?: string },
): JournalRow[] {
  const days = new Map<string, JournalListEntry>();
  // An empty day whose neighbors have not loaded yet has no place to go.
  for (const date of open) if (covers(feed, date)) days.set(date, { date });
  for (const entry of feed.pages.flatMap((page) => page.empty))
    if (days.has(entry.date)) days.set(entry.date, entry);
  for (const page of feed.pages)
    for (const entry of page.entries) days.set(entry.date, entry);

  const rows: JournalRow[] = [];
  let newer: string | undefined;
  for (const entry of [...days.values()].sort((a, b) =>
    b.date.localeCompare(a.date),
  )) {
    if (until && entry.date > until) continue;
    if (newer) {
      const from = addDays(entry.date, 1);
      const to = addDays(newer, -1);
      if (from <= to)
        rows.push({
          days: daysBetween(from, to) + 1,
          from,
          key: `gap:${from}`,
          to,
          type: "gap",
        });
    }
    rows.push({ entry, key: entry.date, type: "day" });
    newer = entry.date;
  }
  return rows;
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/**
 * Replace what the feed has for a date, or add the date in its place.
 *
 * A date the feed has not loaded around yet stays out. It comes with the rest.
 */
export function recordEntry<T extends JournalFeed>(
  feed: T,
  entry: JournalListEntry,
): T {
  if (!covers(feed, entry.date)) return feed;
  const index = feed.pages.findIndex(
    (page) => page.older === null || entry.date >= page.older,
  );
  const list = entry.document_id ? "entries" : "empty";
  const others = ({ date }: JournalListEntry) => date !== entry.date;
  return {
    ...feed,
    pages: feed.pages.map((page, at) => {
      const next = {
        ...page,
        empty: page.empty.filter(others),
        entries: page.entries.filter(others),
      };
      if (at === index)
        next[list] = [...next[list], entry].sort((a, b) =>
          b.date.localeCompare(a.date),
        );
      return next;
    }),
  };
}
