"use client";

import type { Page } from "@acme/db/schema";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import {
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@acme/ui/sidebar";
import {
  SwipeAction,
  SwipeActionContent,
  SwipeActionReveal,
} from "@acme/ui/swipe-action";
import { cn } from "@acme/ui/utils";
import { FileText, MoreHorizontal, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, HTMLAttributes } from "react";
import { useRef, useState } from "react";
import type { useTreeItem } from "~/components/tree-drag";
import { useTreeItemMoves } from "~/hooks/use-tree-item-moves";
import { pageName } from "~/lib/page-and-folder-names";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import {
  DeletePageButton,
  DeletePageDialog,
  DeletePageDialogTrigger,
} from "./delete-page-button";

type AppSidebarPageItemProps = {
  page: Page;
  className?: string;
  dragActivatorProps?: HTMLAttributes<HTMLDivElement>;
  isDragging?: boolean;
  itemProps?: ComponentProps<"li">;
  rowProps?: ReturnType<typeof useTreeItem>["rowProps"];
};

export function AppSidebarPageItem({
  page,
  className,
  dragActivatorProps,
  isDragging = false,
  itemProps,
  rowProps,
}: AppSidebarPageItemProps) {
  const workspaceId = useWorkspaceId();
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const actionTrigger = useRef<HTMLButtonElement | null>(null);
  const [deleteFromMenu, setDeleteFromMenu] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const moves = useTreeItemMoves(
    page.node_id
      ? {
          label: pageName(page.title),
          node_id: page.node_id,
          parent_node_id: page.parent_node_id ?? null,
        }
      : undefined,
  );
  const actionsMenu = (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${pageName(page.title)}`}
            className="size-7 shrink-0 group-focus-within/page-row:pointer-events-auto group-focus-within/page-row:opacity-100 group-hover/page-row:pointer-events-auto group-hover/page-row:opacity-100 aria-expanded:pointer-events-auto aria-expanded:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:pointer-events-none [@media(hover:hover)_and_(pointer:fine)]:opacity-0"
            onFocus={(event) => {
              actionTrigger.current = event.currentTarget;
            }}
            onPointerDown={(event) => {
              actionTrigger.current = event.currentTarget;
              event.stopPropagation();
            }}
          >
            <MoreHorizontal className="size-3.5" />
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>{moves.menuItems}</DropdownMenuGroup>
        {moves.menuItems && <DropdownMenuSeparator />}
        <DropdownMenuGroup>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              setDeleteFromMenu(true);
              setIsDeleteDialogOpen(true);
            }}
          >
            <Trash2 />
            Delete page
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const pageHref = `/w/${workspaceId}/pages/${page.id}`;
  const isActive = pathname === pageHref;
  const handlePageNavigationClick = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  return (
    <SidebarMenuSubItem
      {...itemProps}
      className={cn(
        "group/page-row",
        isDragging && "opacity-40",
        isActive && "border-sidebar-primary",
        className,
      )}
    >
      <div {...rowProps} className="relative pointer-coarse:py-0.5">
        <div className="relative z-10">
          <DeletePageDialog
            page={page}
            open={isDeleteDialogOpen}
            onOpenChange={setIsDeleteDialogOpen}
            finalFocus={deleteFromMenu ? actionTrigger : undefined}
          >
            <SwipeAction
              disabled={isDragging}
              className="rounded-md md:hidden"
              onFullSwipe={() => {
                setDeleteFromMenu(false);
                setIsDeleteDialogOpen(true);
              }}
            >
              <SwipeActionReveal className="pl-1">
                <DeletePageDialogTrigger
                  onClick={() => setDeleteFromMenu(false)}
                  render={
                    <DeletePageButton
                      variant="ghost"
                      className="h-10 w-full rounded-lg bg-destructive/10 in-data-full-swipe:bg-destructive px-3 in-data-full-swipe:text-destructive-foreground text-destructive hover:bg-destructive/15 hover:text-destructive"
                    >
                      Delete
                    </DeletePageButton>
                  }
                />
              </SwipeActionReveal>
              <SwipeActionContent
                data-active={isActive || undefined}
                className="flex items-center rounded-md"
                {...dragActivatorProps}
              >
                <SidebarMenuSubButton
                  isActive={isActive}
                  className="min-h-7 rounded-md"
                  render={
                    <Link
                      draggable={false}
                      data-tree-drag-handle
                      aria-current={isActive ? "page" : undefined}
                      href={pageHref}
                      onClick={handlePageNavigationClick}
                      className="flex min-w-0 flex-1 items-center gap-2 truncate"
                    >
                      <FileText
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                      <span className="truncate">{pageName(page?.title)}</span>
                    </Link>
                  }
                />
                {actionsMenu}
              </SwipeActionContent>
            </SwipeAction>
            <SidebarMenuSubButton
              isActive={isActive}
              className="journl-page-row-control min-h-7 rounded-md"
              render={
                <div
                  {...dragActivatorProps}
                  className="hidden select-none items-center md:flex"
                >
                  <Link
                    draggable={false}
                    data-tree-drag-handle
                    aria-current={isActive ? "page" : undefined}
                    href={pageHref}
                    onClick={handlePageNavigationClick}
                    className="flex min-w-0 flex-1 items-center gap-2 truncate"
                  >
                    <FileText
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                    <span className="truncate">{pageName(page?.title)}</span>
                  </Link>
                  {actionsMenu}
                </div>
              }
            />
          </DeletePageDialog>
        </div>
      </div>
    </SidebarMenuSubItem>
  );
}
