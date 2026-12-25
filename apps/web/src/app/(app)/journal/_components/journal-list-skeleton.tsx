import { JournalEntrySkeleton } from "./journal-entry-skeleton";

export function JournalListSkeleton() {
  return (
    <div className="journal-column journal-column-start">
      <JournalEntrySkeleton className="journal-day" hasContent={false} />
      <JournalEntrySkeleton className="journal-day" />
    </div>
  );
}
