import { FolderDeleteAction } from "~/app/(app)/folders/_components/folder-delete-action";
import { FolderNestedPagesList } from "~/app/(app)/folders/_components/folder-nested-pages-list";
import { FolderTitleInput } from "~/app/(app)/folders/_components/folder-title-input";
import { workspaceApi } from "~/trpc/server";
import { redirectToMovedItem } from "~/workspaces/routes";

export default async function FolderDetailsPage({
  params,
}: PageProps<"/w/[workspaceId]/folders/[folderId]">) {
  const { folderId: id, workspaceId } = await params;
  const folder = await workspaceApi(workspaceId).folders.getById({ id });

  if (!folder) return redirectToMovedItem("folders", id);

  return (
    <div
      data-workspace-section
      className="flex min-h-full flex-col gap-8 pt-8 pb-20"
    >
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-4">
          <h1 className="font-medium text-muted-foreground text-sm">Title</h1>
          <FolderDeleteAction folder={folder} />
        </div>
        <FolderTitleInput
          folder={{
            id: folder.id,
            name: folder.name,
            node_id: folder.node_id,
            parent_node_id: folder.parent_node_id,
          }}
        />
      </section>

      <FolderNestedPagesList rootParentNodeId={folder.node_id ?? null} />
    </div>
  );
}
