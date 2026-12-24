import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { withAuth } from "~/app/_guards/page-guards";
import { routeWorkspaces } from "~/workspaces/legacy-page";

export default withAuth(async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const [{ workspaceId }, spaces] = await Promise.all([
    params,
    routeWorkspaces(),
  ]);
  if (
    (await headers()).get("x-workspace-id") !== workspaceId ||
    !spaces.some((space) => space.id === workspaceId)
  )
    notFound();
  return children;
});
