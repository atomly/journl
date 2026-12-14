import { withAuth } from "~/app/_guards/page-guards";
import { getAppPreferences } from "~/preferences/get-preferences";
import {
  journalEntriesOptions,
  journalTimelineOptions,
} from "~/trpc/options/journal-entries-query-options";
import { HydrateClient, prefetch, trpc } from "~/trpc/server";
import { JournalList } from "./_components/journal-list";

export default withAuth(async function JournalPage() {
  const preferences = await getAppPreferences();
  const isEntriesOnly = preferences.journalTimelineView === "entries";
  const options = isEntriesOnly
    ? journalEntriesOptions(trpc)
    : journalTimelineOptions(trpc);
  prefetch(options);
  return (
    <HydrateClient queryKey={options.queryKey}>
      <JournalList className="h-full w-full" />
    </HydrateClient>
  );
});
