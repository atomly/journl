import { notFound } from "next/navigation";
import { withAuth } from "~/app/_guards/page-guards";
import { getWorkspaces } from "~/workspaces/routes";

export default withAuth(async function WorkspaceLayout({
  children,
  params,
}: LayoutProps<"/w/[workspaceId]">) {
  const [{ workspaceId }, workspaces] = await Promise.all([
    params,
    getWorkspaces(),
  ]);
  if (!workspaces.some((workspace) => workspace.id === workspaceId)) notFound();
  return children;
});
