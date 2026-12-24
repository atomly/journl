import { FolderDeleteAction } from "~/app/(app)/folders/_components/folder-delete-action";
import { FolderNestedPagesList } from "~/app/(app)/folders/_components/folder-nested-pages-list";
import { FolderTitleInput } from "~/app/(app)/folders/_components/folder-title-input";
import { api } from "~/trpc/server";
import { redirectMovedItem } from "~/workspaces/legacy-page";

export default async function FolderDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id, workspaceId } = await params;
  const folder = await api.folders.getById({ id });

  if (!folder)
    return redirectMovedItem("folders", id, workspaceId, await searchParams);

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
