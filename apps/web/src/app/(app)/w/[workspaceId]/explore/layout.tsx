import { ExplorePageScroll } from "~/app/(app)/explore/_components/explore-page-scroll";
import { ExploreStateProvider } from "~/app/(app)/explore/_components/explore-state-provider";
import { getSession } from "~/auth/server";

export default async function ExploreLayout({
  children,
  params,
}: {
  params: Promise<{ workspaceId: string }>;
  children: React.ReactNode;
}) {
  const [session, { workspaceId }] = await Promise.all([getSession(), params]);
  return (
    <ExploreStateProvider
      owner={session ? `${session.user.id}:${workspaceId}` : undefined}
    >
      <ExplorePageScroll>{children}</ExplorePageScroll>
    </ExploreStateProvider>
  );
}
