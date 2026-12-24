"use client";

import { JournalEntrySkeleton } from "~/app/(app)/journal/_components/journal-entry-skeleton";
import { JournalListSkeleton } from "~/app/(app)/journal/_components/journal-list-skeleton";
import { useWorkspacePathname } from "~/workspaces/navigation";

/**
 * Lets a workspace open before its content is there. Next.js preloads a route
 * up to its first loading file, so without one every switch waits for the
 * server.
 */
export default function Loading() {
  const pathname = useWorkspacePathname();
  if (pathname === "/journal") return <JournalListSkeleton />;
  if (pathname.startsWith("/journal/"))
    return (
      <div data-reading-surface className="pt-8 pb-20">
        <JournalEntrySkeleton hasContent />
      </div>
    );
  return null;
}
