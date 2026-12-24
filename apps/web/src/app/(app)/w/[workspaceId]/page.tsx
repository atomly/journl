import { redirect } from "next/navigation";
import { workspacePath } from "~/workspaces/paths";

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  redirect(workspacePath("/journal", (await params).workspaceId));
}
