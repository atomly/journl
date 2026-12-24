"use client";

import { Button } from "@acme/ui/button";
import { Collapsible, CollapsibleContent } from "@acme/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Input } from "@acme/ui/input";
import { Skeleton } from "@acme/ui/skeleton";
import { cn } from "@acme/ui/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  FileText,
  FolderClosed,
  FolderOpen,
  Loader2,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useNavigationSidebar } from "~/app/(app)/@appSidebar/_components/app-sidebar-provider";
import {
  TreeDragProvider,
  TreeFolderIcon,
  useTreeItem,
  useTreeRoot,
} from "~/components/tree-drag";
import { TreeDropLine } from "~/components/tree-drag-marks";
import { useMoveTreeItem } from "~/hooks/use-move-tree-item";
import { useTreeChildren } from "~/hooks/use-tree-children";
import {
  TreeMoveProvider,
  useTreeItemMoves,
} from "~/hooks/use-tree-item-moves";
import type { TreeFolder, TreeItem, TreePage } from "~/lib/tree-model";
import {
  updateNode,
  updatePageTitleInNestedPages,
} from "~/trpc/cache/tree-cache";
import { useTRPC } from "~/trpc/react";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { AppSidebarTreeActions } from "../../@appSidebar/_components/app-sidebar-tree-actions";
import { DeleteFolderDialog } from "../../@appSidebar/_components/delete-folder-button";
import { DeletePageDialog } from "../../@appSidebar/_components/delete-page-button";

const INDENT_PX = 20;
const TREE_ROW_CLASSNAME =
  "group/tree-row flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 transition-colors";
const MAX_PAGE_TITLE_LENGTH = 500;
const MAX_FOLDER_TITLE_LENGTH = 500;
const PAGE_DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "numeric",
  year: "numeric",
});

type FolderNestedPagesListProps = {
  rootParentNodeId?: string | null;
};

type TreeLevelProps = {
  itemIndentClassName: string;
  openFolders: Record<string, boolean>;
  parentNodeId: string | null;
  setFolderOpen: (folderNodeId: string, open: boolean) => void;
};

type FolderTreeData = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  items: TreeItem[];
  loadMoreRef: RefObject<HTMLDivElement | null>;
  shouldRenderNestedContent: boolean;
  shouldShowInitialSkeleton: boolean;
};

function RootFolderEmptyState({
  parentNodeId,
}: {
  parentNodeId: string | null;
}) {
  return (
    <div className="-m-2 rounded-[calc(var(--radius-3xl)-2px)] bg-muted/25 px-5 py-6 sm:px-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-background">
            <FolderClosed className="size-4 text-link" />
          </div>
          <div className="max-w-lg space-y-1">
            <p className="font-medium text-sm">This folder is empty</p>
            <p className="text-muted-foreground text-sm">
              Add a page or a nested folder to start organizing this space.
            </p>
          </div>
        </div>

        <AppSidebarTreeActions
          kind="folder"
          parentNodeId={parentNodeId}
          triggerVariant="empty-state"
        />
      </div>
    </div>
  );
}

function DraggablePageRow({
  itemIndentClassName,
  page,
  parentNodeId,
}: {
  itemIndentClassName: string;
  page: TreePage;
  parentNodeId: string | null;
}) {
  const workspaceId = useWorkspaceId();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState(page.title);
  const [titleError, setTitleError] = useState(false);
  const shouldSkipBlurCommitRef = useRef(false);
  const titleVersionRef = useRef(page.updated_at);
  const moves = useTreeItemMoves({
    label: page.title || "New page",
    node_id: page.node_id,
    parent_node_id: parentNodeId,
  });
  const pageHref = `/w/${workspaceId}/pages/${page.id}`;
  const isActive = pathname === pageHref;
  const treeQueryFilter = trpc.tree.getChildrenPaginated.infiniteQueryFilter();
  const nestedFolderPagesQueryFilter =
    trpc.tree.getNestedPagesPaginated.infiniteQueryFilter();
  const { mutate: updatePageTitle } = useMutation(
    trpc.pages.updateTitle.mutationOptions({}),
  );
  const { handleProps, isDragging, itemProps, rowProps } = useTreeItem({
    disabled: isEditing,
    edgeId: page.edge_id,
    item: { kind: "page", nodeId: page.node_id },
    label: page.title || "New page",
    parentNodeId,
  });

  useEffect(() => {
    if (!isEditing && !titleError) setDraftTitle(page.title);
  }, [page.title, titleError, isEditing]);

  const commitTitle = useCallback(
    (nextTitle: string) => {
      setTitleError(false);
      if (nextTitle === page.title) {
        return;
      }

      const updateCaches = (saved: { updated_at: string }) => {
        updateNode({
          nodeId: page.node_id,
          queryClient,
          queryFilter: treeQueryFilter,
          updater: (item) =>
            item.kind === "page"
              ? {
                  ...item,
                  page: {
                    ...item.page,
                    title: nextTitle,
                    updated_at: saved.updated_at,
                  },
                }
              : item,
        });

        updatePageTitleInNestedPages({
          pageId: page.id,
          queryClient,
          queryFilter: nestedFolderPagesQueryFilter,
          title: nextTitle,
        });
      };
      updatePageTitle(
        {
          expected_updated_at: titleVersionRef.current,
          id: page.id,
          title: nextTitle,
        },
        {
          onError: () => {
            setDraftTitle(nextTitle);
            setIsEditing(true);
            setTitleError(true);
            void queryClient.invalidateQueries(treeQueryFilter);
            void queryClient.invalidateQueries(nestedFolderPagesQueryFilter);
          },
          onSuccess: (saved) => {
            titleVersionRef.current = saved.updated_at;
            updateCaches(saved);
            void queryClient.invalidateQueries(nestedFolderPagesQueryFilter);
          },
        },
      );
    },
    [
      nestedFolderPagesQueryFilter,
      page.id,
      page.node_id,
      page.title,
      queryClient,
      treeQueryFilter,
      updatePageTitle,
    ],
  );

  return (
    <DeletePageDialog
      page={page}
      open={isDeleteDialogOpen}
      onOpenChange={setIsDeleteDialogOpen}
    >
      <div className={itemIndentClassName}>
        <div {...itemProps} {...rowProps} className="relative py-1">
          <div
            className={cn(
              TREE_ROW_CLASSNAME,
              "relative z-10 select-none hover:bg-muted/60",
              isActive && "bg-primary/5 ring-1 ring-primary/20",
              isDragging && "opacity-40",
            )}
            {...handleProps}
          >
            {isEditing ? (
              <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                <span className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md border bg-background">
                    <FileText className="size-3 text-muted-foreground" />
                  </span>
                  {titleError && (
                    <span role="alert" className="text-destructive text-xs">
                      Title not saved. Your draft is kept; copy it before
                      leaving.
                    </span>
                  )}
                  <Input
                    autoFocus
                    maxLength={MAX_PAGE_TITLE_LENGTH}
                    value={draftTitle}
                    onBlur={() => {
                      if (shouldSkipBlurCommitRef.current) {
                        shouldSkipBlurCommitRef.current = false;
                        return;
                      }

                      setIsEditing(false);
                      commitTitle(draftTitle);
                    }}
                    onChange={(event) => {
                      setDraftTitle(event.target.value);
                    }}
                    onFocus={(event) => {
                      event.currentTarget.select();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }

                      if (event.key === "Escape") {
                        event.preventDefault();
                        shouldSkipBlurCommitRef.current = true;
                        setDraftTitle(page.title);
                        setIsEditing(false);
                      }
                    }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                    }}
                    placeholder="New page"
                    className="h-8"
                  />
                </span>
                <span className="shrink-0 text-muted-foreground text-xs">
                  {PAGE_DATE_FORMATTER.format(new Date(page.updated_at))}
                </span>
              </div>
            ) : (
              <Link
                draggable={false}
                data-tree-drag-handle
                href={pageHref}
                className="flex min-w-0 flex-1 items-center justify-between gap-2"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md border bg-background">
                    <FileText className="size-3 text-muted-foreground" />
                  </span>
                  <span className="truncate font-medium">
                    {page.title || "New page"}
                  </span>
                </span>
                <span className="shrink-0 text-muted-foreground text-xs">
                  {PAGE_DATE_FORMATTER.format(new Date(page.updated_at))}
                </span>
              </Link>
            )}

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    aria-label="Page settings"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-md bg-transparent! p-0 text-muted-foreground"
                    onPointerDown={(event) => {
                      event.stopPropagation();
                    }}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                    }}
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    onClick={() => {
                      titleVersionRef.current = page.updated_at;
                      setTitleError(false);
                      setDraftTitle(page.title);
                      setIsEditing(true);
                    }}
                  >
                    <Pencil className="size-3.5" />
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => {
                      setIsDeleteDialogOpen(true);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                    Delete
                  </DropdownMenuItem>
                  {moves.menuItems}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </DeletePageDialog>
  );
}

function DraggableFolderRow({
  folder,
  isPending = false,
  itemIndentClassName,
  openFolders,
  parentNodeId,
  setFolderOpen,
}: {
  folder: TreeFolder;
  isPending?: boolean;
  itemIndentClassName: string;
  openFolders: Record<string, boolean>;
  parentNodeId: string | null;
  setFolderOpen: (folderNodeId: string, open: boolean) => void;
}) {
  const workspaceId = useWorkspaceId();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const { isMobile, openMobile, setOpenMobile } = useNavigationSidebar();
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [draftName, setDraftName] = useState(folder.name);
  const shouldSkipBlurCommitRef = useRef(false);
  const moves = useTreeItemMoves({
    label: folder.name || "New folder",
    node_id: folder.node_id,
    parent_node_id: parentNodeId,
  });
  const folderHref = `/w/${workspaceId}/folders/${folder.id}`;
  const isActive = pathname === folderHref;
  const isOpen = openFolders[folder.node_id] ?? false;
  const { handleProps, isDragging, itemProps, rowProps } = useTreeItem({
    disabled: isEditing || isPending,
    edgeId: folder.edge_id,
    item: { kind: "folder", nodeId: folder.node_id },
    label: folder.name || "New folder",
    open: isOpen,
    parentNodeId,
  });
  const treeData = useTreeChildren({
    enabled: isOpen,
    parentNodeId: folder.node_id,
  });
  useEffect(() => {
    setDraftName(folder.name);
  }, [folder.name]);

  const treeQueryFilter = trpc.tree.getChildrenPaginated.infiniteQueryFilter();
  const { mutate: renameFolder } = useMutation(
    trpc.folders.rename.mutationOptions({}),
  );

  const commitFolderName = useCallback(
    (nextName: string) => {
      if (nextName === folder.name) {
        return;
      }

      queryClient.setQueryData(
        trpc.folders.getByUser.queryOptions().queryKey,
        (old) => {
          if (!old) {
            return old;
          }

          return old.map((item) =>
            item.id === folder.id ? { ...item, name: nextName } : item,
          );
        },
      );

      updateNode({
        nodeId: folder.node_id,
        queryClient,
        queryFilter: treeQueryFilter,
        updater: (item) =>
          item.kind === "folder"
            ? {
                ...item,
                folder: {
                  ...item.folder,
                  name: nextName,
                },
              }
            : item,
      });

      renameFolder(
        {
          id: folder.id,
          name: nextName,
        },
        {
          onError: () => {
            void queryClient.invalidateQueries({
              queryKey: trpc.folders.getByUser.queryOptions().queryKey,
            });
            void queryClient.invalidateQueries(treeQueryFilter);
          },
        },
      );
    },
    [
      folder.id,
      folder.name,
      folder.node_id,
      queryClient,
      renameFolder,
      treeQueryFilter,
      trpc.folders.getByUser,
    ],
  );

  return (
    <DeleteFolderDialog
      folder={folder}
      open={isDeleteDialogOpen}
      onOpenChange={setIsDeleteDialogOpen}
    >
      <Collapsible
        open={isOpen}
        onOpenChange={(open) => {
          setFolderOpen(folder.node_id, open);
        }}
        className="group/folder-collapsible"
      >
        <div {...itemProps} className={itemIndentClassName}>
          <div
            {...(isPending ? undefined : rowProps)}
            className="relative py-1"
          >
            <div
              {...handleProps}
              className={cn(
                TREE_ROW_CLASSNAME,
                "group/folder-navigation relative z-10",
                isActive && "bg-primary/5 ring-1 ring-primary/20",
                isDragging && "opacity-40",
              )}
            >
              {isEditing ? (
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="relative flex size-3 shrink-0 items-center justify-center text-link">
                    {isOpen ? (
                      <FolderOpen className="size-3 shrink-0" />
                    ) : (
                      <FolderClosed className="size-3 shrink-0" />
                    )}
                  </span>
                  <Input
                    autoFocus
                    maxLength={MAX_FOLDER_TITLE_LENGTH}
                    value={draftName}
                    onBlur={() => {
                      if (shouldSkipBlurCommitRef.current) {
                        shouldSkipBlurCommitRef.current = false;
                        return;
                      }

                      setIsEditing(false);
                      commitFolderName(draftName);
                    }}
                    onChange={(event) => {
                      setDraftName(event.target.value);
                    }}
                    onFocus={(event) => {
                      event.currentTarget.select();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }

                      if (event.key === "Escape") {
                        event.preventDefault();
                        shouldSkipBlurCommitRef.current = true;
                        setDraftName(folder.name);
                        setIsEditing(false);
                      }
                    }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                    }}
                    placeholder="New folder"
                    className="h-8"
                  />
                </span>
              ) : (
                <button
                  data-tree-drag-handle
                  type="button"
                  aria-expanded={isOpen}
                  aria-label={`${isOpen ? "Collapse" : "Expand"} ${folder.name || "New folder"}`}
                  onClick={() => setFolderOpen(folder.node_id, !isOpen)}
                  className="flex w-full min-w-0 items-center gap-1.5 text-left"
                >
                  <TreeFolderIcon
                    className="text-link"
                    nodeId={folder.node_id}
                    open={isOpen}
                  />
                  <span className="line-clamp-1 min-w-0 flex-1 truncate text-left font-medium">
                    {folder.name || "New folder"}
                  </span>
                </button>
              )}

              <div className="ml-1 flex shrink-0 items-center gap-0.5">
                {!isEditing ? (
                  isPending ? (
                    <output className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" />
                      <span className="sr-only">
                        Folder is still being created
                      </span>
                    </output>
                  ) : (
                    <Link
                      href={folderHref}
                      aria-label={`Open ${folder.name || "New folder"}`}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                      }}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (isMobile || openMobile) {
                          setOpenMobile(false);
                        }
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground opacity-100 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-focus-within/folder-navigation:opacity-100 group-hover/folder-navigation:opacity-100 md:opacity-0"
                    >
                      <ArrowRight className="size-4" />
                    </Link>
                  )
                ) : null}

                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        type="button"
                        aria-label="Folder settings"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-md bg-transparent! p-0 text-muted-foreground"
                        disabled={isPending}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                        }}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                        }}
                      >
                        <MoreHorizontal className="size-4" />
                      </Button>
                    }
                  />
                  <DropdownMenuContent align="end">
                    <DropdownMenuGroup>
                      <DropdownMenuItem
                        onClick={() => {
                          setDraftName(folder.name);
                          setIsEditing(true);
                        }}
                      >
                        <Pencil className="size-3.5" />
                        Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => {
                          setIsDeleteDialogOpen(true);
                        }}
                      >
                        <Trash2 className="size-3.5" />
                        Delete
                      </DropdownMenuItem>
                      {moves.menuItems}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>

                <AppSidebarTreeActions
                  disabled={isPending}
                  kind="folder"
                  folder={folder}
                  parentNodeId={folder.node_id}
                  triggerVariant="inline"
                  onCreateStart={() => {
                    setFolderOpen(folder.node_id, true);
                  }}
                  onCreateSuccess={() => {
                    setFolderOpen(folder.node_id, true);
                  }}
                />
              </div>
            </div>
          </div>

          {treeData.shouldRenderNestedContent ? (
            <CollapsibleContent
              animateHeight
              className={cn(treeData.items.length > 0 && "py-1")}
            >
              <FolderTreeRows
                itemIndentClassName="ml-3 pl-2"
                openFolders={openFolders}
                parentNodeId={folder.node_id}
                setFolderOpen={setFolderOpen}
                treeData={treeData}
              />
            </CollapsibleContent>
          ) : null}
        </div>
      </Collapsible>
    </DeleteFolderDialog>
  );
}

function FolderTreeRows({
  itemIndentClassName,
  openFolders,
  parentNodeId,
  setFolderOpen,
  treeData,
}: TreeLevelProps & {
  treeData: FolderTreeData;
}) {
  return (
    <>
      {treeData.shouldShowInitialSkeleton ? (
        <div className={itemIndentClassName}>
          <div className="relative py-1">
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
        </div>
      ) : null}

      {treeData.items.map((item) => {
        if (item.pending && item.kind === "page")
          return (
            <div key={item.node_id} className={itemIndentClassName}>
              <Skeleton className="my-1 h-9 w-full rounded-lg" />
            </div>
          );
        return item.kind === "folder" ? (
          <DraggableFolderRow
            key={`${item.kind}-${item.node_id}`}
            folder={item.folder}
            isPending={item.pending}
            itemIndentClassName={itemIndentClassName}
            openFolders={openFolders}
            parentNodeId={parentNodeId}
            setFolderOpen={setFolderOpen}
          />
        ) : (
          <DraggablePageRow
            key={`${item.kind}-${item.node_id}`}
            itemIndentClassName={itemIndentClassName}
            page={item.page}
            parentNodeId={parentNodeId}
          />
        );
      })}

      {treeData.isFetchingNextPage ? (
        <div className={itemIndentClassName}>
          <div className="relative py-1">
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
        </div>
      ) : null}

      {treeData.hasNextPage ? (
        <div className={itemIndentClassName} aria-hidden>
          <div className="relative py-1">
            <div ref={treeData.loadMoreRef} className="h-px w-full" />
          </div>
        </div>
      ) : null}
    </>
  );
}

function FolderTree({ parentNodeId }: { parentNodeId: string | null }) {
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const setFolderOpen = useCallback(
    (id: string, open: boolean) =>
      setChosen((previous) => ({ ...previous, [id]: open })),
    [],
  );
  const treeData = useTreeChildren({ parentNodeId });
  const { line, openFolders, ref } = useTreeRoot({
    indent: INDENT_PX,
    openFolders: chosen,
    parentNodeId,
    setFolderOpen,
  });
  return (
    <div
      ref={ref}
      className="relative overflow-x-clip rounded-3xl border bg-background/80 p-2 shadow-xs"
    >
      {treeData.items.length === 0 && !treeData.shouldShowInitialSkeleton ? (
        <RootFolderEmptyState parentNodeId={parentNodeId} />
      ) : (
        <FolderTreeRows
          itemIndentClassName=""
          openFolders={openFolders}
          parentNodeId={parentNodeId}
          setFolderOpen={setFolderOpen}
          treeData={treeData}
        />
      )}
      <TreeDropLine at={line} />
    </div>
  );
}

export function FolderNestedPagesList({
  rootParentNodeId = null,
}: FolderNestedPagesListProps) {
  const { mutate: moveItem, isPending: isMoving } = useMoveTreeItem();
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-base">Content</h2>
          <p className="text-muted-foreground text-sm">
            Includes folders and pages in this folder:
          </p>
        </div>
        <AppSidebarTreeActions
          kind="folder"
          parentNodeId={rootParentNodeId}
          triggerVariant="inline"
        />
      </div>

      <TreeDragProvider
        disabled={isMoving}
        onDrop={({ item }, { destination }) =>
          moveItem({ destination, node_id: item.nodeId })
        }
      >
        <TreeMoveProvider side="bottom">
          <FolderTree parentNodeId={rootParentNodeId} />
        </TreeMoveProvider>
      </TreeDragProvider>
    </section>
  );
}
