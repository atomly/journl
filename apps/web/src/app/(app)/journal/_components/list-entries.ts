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
