"use client";

import { usePathname } from "next/navigation";
import { JournalEntrySkeleton } from "./journal-entry-skeleton";

export function JournalListSkeleton() {
  const [, , , , date] = usePathname().split("/");
  return (
    <div
      className="journal-column journal-column-start"
      // The journal opens at its start, but a day opens at the top of the page.
      data-opens-at={date ? "day" : "start"}
    >
      <JournalEntrySkeleton className="journal-day" hasContent={false} />
      <JournalEntrySkeleton className="journal-day" />
    </div>
  );
}
