"use client";

import type { Folder } from "@acme/db/schema";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import {
  FilePlus2,
  FolderPlus,
  MoreHorizontal,
  Plus,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useCreateTreeItem } from "~/hooks/use-create-tree-item";
import { useTreeItemMoves } from "~/hooks/use-tree-item-moves";
import { folderName } from "~/lib/page-and-folder-names";
import { useNavigationSidebar } from "./app-sidebar-provider";
import { DeleteFolderDialog } from "./delete-folder-button";

const TRIGGER_STYLES = {
  "empty-state":
    "h-10 rounded-full px-4 text-muted-foreground hover:bg-accent/50 hover:text-foreground",
  inline: "h-8 w-8 rounded-md p-0",
  sidebar:
    "absolute top-1/2 right-1.5 z-10 h-6 w-6 -translate-y-1/2 rounded-sm p-0 text-sidebar-foreground transition-opacity hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:bg-sidebar-accent focus-visible:text-sidebar-accent-foreground group-data-[collapsible=icon]:hidden md:pointer-events-none md:opacity-0 md:group-hover/tree-row:pointer-events-auto md:group-hover/tree-row:opacity-100 md:group-focus-within/tree-row:pointer-events-auto md:group-focus-within/tree-row:opacity-100",
};

type AppSidebarTreeActionsProps = {
  disabled?: boolean;
  /** The menu also moves and deletes this folder. */
  folder?: Folder;
  onCreateStart?: () => void;
  onCreateSuccess?: () => void;
  parentNodeId: string | null;
  triggerVariant?: keyof typeof TRIGGER_STYLES;
};

/** A menu that adds pages and folders to a folder. */
export function AppSidebarTreeActions({
  disabled = false,
  folder,
  onCreateStart,
  onCreateSuccess,
  parentNodeId,
  triggerVariant = "sidebar",
}: AppSidebarTreeActionsProps) {
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const { isMobile } = useNavigationSidebar();
  const { createFolder, createPage, isPending } = useCreateTreeItem({
    onCreated: onCreateSuccess,
    onStart: onCreateStart,
    parentNodeId,
  });
  const busy = disabled || isPending;
  const moves = useTreeItemMoves(
    folder?.node_id
      ? {
          label: folderName(folder.name),
          node_id: folder.node_id,
          parent_node_id: folder.parent_node_id ?? null,
        }
      : undefined,
  );
  const menu = (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={
              folder ? `Actions for ${folderName(folder.name)}` : "Add item"
            }
            variant="ghost"
            className={TRIGGER_STYLES[triggerVariant]}
            onClick={(event) => event.stopPropagation()}
            disabled={busy}
          >
            {folder ? (
              <MoreHorizontal className="size-3.5" />
            ) : (
              <Plus className="size-3.5" />
            )}
            {triggerVariant === "empty-state" && "Add content"}
          </Button>
        }
      />
      <DropdownMenuContent
        align="end"
        side={isMobile ? "bottom" : "right"}
        sideOffset={6}
      >
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={createPage} disabled={busy}>
            <FilePlus2 />
            New page
          </DropdownMenuItem>
          <DropdownMenuItem onClick={createFolder} disabled={busy}>
            <FolderPlus />
            New folder
          </DropdownMenuItem>
          {moves.menuItems}
          {folder && (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setIsDeleteOpen(true)}
            >
              <Trash2 />
              Delete folder
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  if (!folder) return menu;
  return (
    <DeleteFolderDialog
      folder={folder}
      open={isDeleteOpen}
      onOpenChange={setIsDeleteOpen}
    >
      {menu}
    </DeleteFolderDialog>
  );
}
