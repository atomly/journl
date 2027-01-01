"use client";

import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { TableCell } from "@acme/ui/table";
import { toast } from "@acme/ui/toast";
import { cn } from "@acme/ui/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  FileText,
  FolderInput,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useRef, useState } from "react";
import { useNamed, useRename } from "~/components/editor/use-page-title";
import { pageName } from "~/lib/page-and-folder-names";
import type { PageListItem } from "~/trpc";
import { useTRPC } from "~/trpc/react";
import type { MovingItem } from "~/workspaces/tree-move-picker";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { DeletePageDialog } from "../../@appSidebar/_components/delete-page-button";
import { PageNameInput } from "./page-name-input";
import { PagesTableRow } from "./pages-table";

export type FolderTone = "mint" | "peach" | "neutral";

type PagesViewRowProps = {
  page: PageListItem;
  tone: FolderTone;
  onMove: (item: MovingItem, anchor: Element | null) => void;
};

export function PagesViewRow({
  page: listed,
  tone,
  onMove,
}: PagesViewRowProps) {
  const page = useNamed(listed);
  const { input, start } = useRename(page);
  const workspaceId = useWorkspaceId();
  const actionsRef = useRef<HTMLButtonElement>(null);
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const treeQueryFilter = trpc.tree.getChildrenPaginated.infiniteQueryFilter();

  const pageHref = `/w/${workspaceId}/pages/${page.id}`;
  const isActive = pathname === pageHref;

  const { mutate: duplicatePage, isPending: isDuplicating } = useMutation(
    trpc.pages.duplicate.mutationOptions({
      onError: () =>
        toast.add({
          description: "Couldn't duplicate the page. Please try again.",
          priority: "high",
          type: "error",
        }),
      onSettled: () => {
        void queryClient.invalidateQueries({
          queryKey: trpc.pages.getAll.pathKey(),
        });
        void queryClient.invalidateQueries(treeQueryFilter);
      },
    }),
  );

  const actionsMenu = (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <Button
            ref={actionsRef}
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${pageName(page.title)}`}
            className="journl-pages-actions group-focus-within/pages-row:pointer-events-auto group-focus-within/pages-row:opacity-100 group-hover/pages-row:pointer-events-auto group-hover/pages-row:opacity-100 aria-expanded:pointer-events-auto aria-expanded:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:pointer-events-none [@media(hover:hover)_and_(pointer:fine)]:opacity-0"
          >
            <MoreHorizontal />
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={start}>
            <Pencil />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!page.node_id}
            onClick={() => {
              if (!page.node_id) return;
              onMove(
                {
                  label: pageName(page.title),
                  node_id: page.node_id,
                  parent_node_id: page.parent_node_id ?? null,
                },
                actionsRef.current,
              );
            }}
          >
            <FolderInput />
            Move to…
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isDuplicating}
            onClick={() => {
              duplicatePage({ id: page.id });
            }}
          >
            <Copy />
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              setIsDeleteDialogOpen(true);
            }}
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const nameCell: ReactNode = input ? (
    <PageNameInput {...input} />
  ) : (
    <Link
      draggable={false}
      href={pageHref}
      aria-current={isActive ? "page" : undefined}
    >
      <FileText aria-hidden="true" />
      <strong className="truncate">{pageName(page.title)}</strong>
    </Link>
  );

  return (
    <DeletePageDialog
      page={page}
      open={isDeleteDialogOpen}
      onOpenChange={setIsDeleteDialogOpen}
    >
      <PagesTableRow data-active={isActive || undefined}>
        <TableCell className="journl-pages-name">{nameCell}</TableCell>
        <TableCell>
          {page.folder_name ? (
            <span
              className={cn("journl-pages-badge", tone !== "neutral" && tone)}
            >
              {page.folder_name}
            </span>
          ) : null}
        </TableCell>
        <TableCell className="p-0">{actionsMenu}</TableCell>
      </PagesTableRow>
    </DeletePageDialog>
  );
}
