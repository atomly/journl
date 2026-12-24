import { withAuth } from "~/app/_guards/page-guards";
import { journalFeedOptions } from "~/trpc/options/journal-entries-query-options";
import { HydrateClient, prefetchInfinite, workspaceTRPC } from "~/trpc/server";

/** Loads the journal around today. The layout shows it. */
export default withAuth(async function JournalPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const trpc = workspaceTRPC(workspaceId);
  return (
    <HydrateClient queryKey={prefetchInfinite(journalFeedOptions(trpc, null))}>
      {null}
    </HydrateClient>
  );
});
