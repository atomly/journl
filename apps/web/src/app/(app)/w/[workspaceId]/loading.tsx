"use client";

import { JournalListSkeleton } from "~/app/(app)/journal/_components/journal-list-skeleton";
import { useJournalReading } from "~/app/(app)/journal/_components/journal-provider";
import { useWorkspacePathname } from "~/workspaces/navigation";

/**
 * Lets a workspace open before its content is there. Next.js preloads a route
 * up to its first loading file, so without one every switch waits for the
 * server.
 */
export default function Loading() {
  const pathname = useWorkspacePathname();
  const { calendarBeside } = useJournalReading();
  if (!/^\/journal(\/|$)/.test(pathname)) return null;
  // The same columns as the journal, so nothing moves when it takes over.
  return (
    <main className="h-full w-full">
      <div className="journal-layout" data-calendar-beside={calendarBeside}>
        <JournalListSkeleton />
      </div>
    </main>
  );
}
