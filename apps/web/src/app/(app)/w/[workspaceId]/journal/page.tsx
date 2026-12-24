import { withAuth } from "~/app/_guards/page-guards";
import { JournalList } from "~/app/(app)/journal/_components/journal-list";
import { getAppPreferences } from "~/preferences/get-preferences";
import {
  journalEntriesOptions,
  journalTimelineOptions,
} from "~/trpc/options/journal-entries-query-options";
import { HydrateClient, prefetchInfinite, workspaceTRPC } from "~/trpc/server";

export default withAuth(async function JournalPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const [preferences, { workspaceId }] = await Promise.all([
    getAppPreferences(),
    params,
  ]);
  const trpc = workspaceTRPC(workspaceId);
  const queryKey =
    preferences.journalTimelineView === "entries"
      ? prefetchInfinite(journalEntriesOptions(trpc))
      : prefetchInfinite(journalTimelineOptions(trpc));
  return (
    <HydrateClient queryKey={queryKey}>
      <JournalList className="h-full w-full" />
    </HydrateClient>
  );
});
