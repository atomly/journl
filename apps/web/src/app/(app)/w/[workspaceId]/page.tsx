import { redirect } from "next/navigation";

export default async function WorkspacePage({
  params,
}: PageProps<"/w/[workspaceId]">) {
  redirect(`/w/${(await params).workspaceId}/journal`);
}
