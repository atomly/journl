"use client";

import { Button } from "@acme/ui/button";
import { cn } from "@acme/ui/utils";
import { FolderPlus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { SidebarMenuAction, SidebarMenuButton } from "~/components/ui/sidebar";
import { useCreateTreeItem } from "~/hooks/use-create-tree-item";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { useNavigationSidebar } from "./app-sidebar-provider";

/** Adds to the top of the workspace, and opens a new page for writing. */
export function useCreateAtTop() {
  const router = useRouter();
  const workspaceId = useWorkspaceId();
  const { setOpenMobile } = useNavigationSidebar();
  return useCreateTreeItem({
    onCreated: (item) => {
      if (item.kind !== "page") return;
      setOpenMobile(false);
      router.push(`/w/${workspaceId}/pages/${item.page.id}`);
    },
    parentNodeId: null,
  });
}

export function NewPageButton() {
  const { createPage, isPending } = useCreateAtTop();
  return (
    <Button
      className="w-full"
      aria-label="New page"
      title="New page"
      onClick={createPage}
      disabled={isPending}
    >
      <Plus className={cn("size-3.5", isPending && "animate-pulse")} />
      New page
    </Button>
  );
}

/** The first row of the tree. It adds a page, or a folder at its end. */
export function NewTreeItemRow() {
  const { createFolder, createPage, isPending } = useCreateAtTop();
  return (
    <div className="journl-navigation-new">
      <SidebarMenuButton
        tooltip="New page"
        className="journl-navigation-row"
        onClick={createPage}
        disabled={isPending}
      >
        <Plus className={cn(isPending && "animate-pulse")} />
        <span className="group-data-[collapsible=icon]:sr-only">New page</span>
      </SidebarMenuButton>
      <SidebarMenuAction
        type="button"
        aria-label="New folder"
        title="New folder"
        className="journl-navigation-row-action"
        onClick={createFolder}
        disabled={isPending}
      >
        <FolderPlus aria-hidden />
      </SidebarMenuAction>
    </div>
  );
}
