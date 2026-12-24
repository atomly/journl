import { notFound } from "next/navigation";
import { z } from "zod/v4";
import { withAuth } from "~/app/_guards/page-guards";
import { journalFeedOptions } from "~/trpc/options/journal-entries-query-options";
import { HydrateClient, prefetchInfinite, workspaceTRPC } from "~/trpc/server";

/** Loads the journal around a day. The layout shows it. */
export default withAuth(async function JournalDayPage({
  params,
}: {
  params: Promise<{ date: string; workspaceId: string }>;
}) {
  const { date, workspaceId } = await params;
  if (!z.iso.date().safeParse(date).success) notFound();
  const trpc = workspaceTRPC(workspaceId);
  return (
    <HydrateClient queryKey={prefetchInfinite(journalFeedOptions(trpc, date))}>
      {null}
    </HydrateClient>
  );
});
