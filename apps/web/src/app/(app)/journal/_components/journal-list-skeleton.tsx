import { JournalEntrySkeleton } from "./journal-entry-skeleton";

export function JournalListSkeleton() {
  return (
    <div data-reading-surface>
      <JournalEntrySkeleton
        className="min-h-96 border-b pt-8 pb-20 md:min-h-124"
        hasContent={false}
      />
      <JournalEntrySkeleton className="border-b pt-8 pb-20" />
    </div>
  );
}
