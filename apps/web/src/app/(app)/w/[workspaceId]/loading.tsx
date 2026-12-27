"use client";

import { usePathname } from "next/navigation";
import { JournalListSkeleton } from "~/app/(app)/journal/_components/journal-list-skeleton";
import { useJournalReading } from "~/app/(app)/journal/_components/journal-provider";

/**
 * Lets a workspace open before its content is there. Next.js preloads a route
 * up to its first loading file, so without one every switch waits for the
 * server.
 */
export default function Loading() {
  const [, , , view] = usePathname().split("/");
  const { calendarBeside } = useJournalReading();
  if (view !== "journal") return null;
  // The same columns as the journal, so nothing moves when it takes over.
  return (
    <main className="h-full w-full">
      <div className="journal-layout" data-calendar-beside={calendarBeside}>
        <JournalListSkeleton />
      </div>
    </main>
  );
}
