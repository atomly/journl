import { redirect } from "next/navigation";
import { withAuth } from "~/app/_guards/page-guards";
import { lastUsedWorkspace } from "~/workspaces/last-used-workspace";
import { getWorkspaces } from "~/workspaces/routes";

/** Where Journl opens: the journal of the workspace used last. */
export default withAuth(async function HomePage() {
  const { id } = lastUsedWorkspace(await getWorkspaces());
  redirect(`/w/${id}/journal`);
});
