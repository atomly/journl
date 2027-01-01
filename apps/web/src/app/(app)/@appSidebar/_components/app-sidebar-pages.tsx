"use client";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@acme/ui/collapsible";
import {
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@acme/ui/sidebar";
import { cn } from "@acme/ui/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, Files, Loader2 } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useId, useState } from "react";
import { useNamed } from "~/components/editor/use-page-title";
import {
  TreeFolderIcon,
  useTreeItem,
  useTreeRoot,
} from "~/components/tree-drag";
import { TreeDropLine } from "~/components/tree-drag-marks";
import { useSidebarExpansion } from "~/hooks/use-sidebar-expansion";
import { useTreeChildren } from "~/hooks/use-tree-children";
import { TreeMoveProvider } from "~/hooks/use-tree-item-moves";
import { folderName, pageName } from "~/lib/page-and-folder-names";
import type { TreeFolder, TreeItem, TreePage } from "~/lib/tree-model";
import { getInfiniteSidebarTreeQueryOptions } from "~/trpc/options/sidebar-tree-query-options";
import { useTRPC } from "~/trpc/react";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { AppSidebarPageItem } from "./app-sidebar-page-item";
import { AppSidebarPageItemSkeleton } from "./app-sidebar-page-item-skeleton";
import { AppSidebarTreeActions } from "./app-sidebar-tree-actions";
import { NewTreeItemRow } from "./new-tree-item";

type AppSidebarPagesProps = {
  defaultOpen?: boolean;
  owner?: string;
};

type SidebarTreeProps = {
  openFolders: Record<string, boolean>;
  parentNodeId: string | null;
  setFolderOpen: (folderNodeId: string, open: boolean) => void;
};

type SidebarTreeData = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  items: TreeItem[];
  loadMoreRef: React.RefObject<HTMLDivElement | null>;
  shouldRenderNestedContent: boolean;
  shouldShowInitialSkeleton: boolean;
};

const DEFAULT_TREE_ITEM_CLASSNAME = "journl-tree-item";
const INDENT_PX = 12;
const TreeDepth = createContext(0);

function DraggablePageRow({
  page: listed,
  parentNodeId,
}: {
  page: TreePage;
  parentNodeId: string | null;
}) {
  const page = useNamed(listed);
  const { handleProps, isDragging, itemProps, rowProps } = useTreeItem({
    edgeId: page.edge_id,
    item: { kind: "page", nodeId: page.node_id },
    label: pageName(page.title),
    parentNodeId,
  });
  return (
    <AppSidebarPageItem
      page={page}
      className={DEFAULT_TREE_ITEM_CLASSNAME}
      dragActivatorProps={handleProps}
      isDragging={isDragging}
      itemProps={itemProps}
      rowProps={rowProps}
    />
  );
}

function DraggableFolderRow({
  folder,
  isPending = false,
  openFolders,
  parentNodeId,
  setFolderOpen,
}: {
  folder: TreeFolder;
  isPending?: boolean;
  openFolders: Record<string, boolean>;
  parentNodeId: string | null;
  setFolderOpen: (folderNodeId: string, open: boolean) => void;
}) {
  const workspaceId = useWorkspaceId();
  const pathname = usePathname();
  const depth = useContext(TreeDepth);
  const { isMobile, setOpenMobile } = useSidebar();
  const folderHref = `/w/${workspaceId}/folders/${folder.id}`;
  const isActive = pathname === folderHref;
  const isOpen = openFolders[folder.node_id] ?? false;
  const { handleProps, isDragging, itemProps, rowProps } = useTreeItem({
    disabled: isPending,
    edgeId: folder.edge_id,
    item: { kind: "folder", nodeId: folder.node_id },
    label: folderName(folder.name),
    open: isOpen,
    parentNodeId,
  });
  const treeData = useTreeChildren({
    enabled: isOpen,
    parentNodeId: folder.node_id,
  });

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={(open) => {
        setFolderOpen(folder.node_id, open);
      }}
      className="group/folder-collapsible"
    >
      <SidebarMenuSubItem
        {...itemProps}
        className={cn(
          "group/folder-item group/tree-row",
          isActive && "border-sidebar-primary",
          isDragging && "opacity-40",
          DEFAULT_TREE_ITEM_CLASSNAME,
        )}
      >
        <div
          {...(isPending ? undefined : rowProps)}
          className="relative pointer-coarse:py-0.5"
        >
          <div
            {...handleProps}
            className="group/folder-navigation relative z-10 flex min-h-7 min-w-0 select-none items-center gap-0.5 rounded-md"
          >
            <SidebarMenuSubButton
              isActive={isActive}
              className="w-full pr-12"
              render={
                <button
                  type="button"
                  data-tree-drag-handle
                  aria-expanded={isOpen}
                  aria-label={`${isOpen ? "Collapse" : "Expand"} ${folderName(folder.name)}`}
                  onClick={() => setFolderOpen(folder.node_id, !isOpen)}
                  className="flex w-full min-w-0 items-center gap-1"
                >
                  <TreeFolderIcon nodeId={folder.node_id} open={isOpen} />
                  <span className="line-clamp-1 min-w-0 flex-1 truncate text-left">
                    {folderName(folder.name)}
                  </span>
                </button>
              }
            />

            {isPending ? (
              <output className="absolute top-1/2 right-7 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-sidebar-foreground/70 opacity-100">
                <Loader2 className="size-3.5 animate-spin" />
                <span className="sr-only">Folder is still being created</span>
              </output>
            ) : (
              <Link
                href={folderHref}
                aria-label={`Open ${folderName(folder.name)}`}
                onPointerDown={(event) => {
                  event.stopPropagation();
                }}
                onClick={(event) => {
                  event.stopPropagation();
                  if (isMobile) {
                    setOpenMobile(false);
                  }
                }}
                className="absolute top-1/2 right-7 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-sidebar-foreground opacity-100 transition-opacity hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-sidebar-ring group-focus-within/folder-navigation:opacity-100 group-hover/folder-navigation:opacity-100 md:opacity-0"
              >
                <ArrowRight className="size-3.5" />
              </Link>
            )}

            <AppSidebarTreeActions
              disabled={isPending}
              folder={folder}
              parentNodeId={folder.node_id}
              onCreateStart={() => {
                setFolderOpen(folder.node_id, true);
              }}
              onCreateSuccess={() => {
                setFolderOpen(folder.node_id, true);
              }}
            />
          </div>
        </div>

        {treeData.shouldRenderNestedContent ? (
          <CollapsibleContent animateHeight>
            <TreeDepth value={depth + 1}>
              <SidebarMenuSub
                className="mx-0 mr-0 gap-0 border-none px-0"
                style={{ "--tree-indent": `${(depth + 1) * INDENT_PX}px` }}
              >
                <SidebarTreeRows
                  openFolders={openFolders}
                  parentNodeId={folder.node_id}
                  setFolderOpen={setFolderOpen}
                  treeData={treeData}
                />
              </SidebarMenuSub>
            </TreeDepth>
          </CollapsibleContent>
        ) : null}
      </SidebarMenuSubItem>
    </Collapsible>
  );
}

function SidebarTreeRows({
  openFolders,
  parentNodeId,
  setFolderOpen,
  treeData,
}: SidebarTreeProps & { treeData: SidebarTreeData }) {
  return (
    <>
      {treeData.shouldShowInitialSkeleton ? (
        <AppSidebarPageItemSkeleton className={DEFAULT_TREE_ITEM_CLASSNAME} />
      ) : null}

      {treeData.items.map((item) => {
        if (item.pending && item.kind === "page")
          return (
            <AppSidebarPageItemSkeleton
              key={item.node_id}
              className={DEFAULT_TREE_ITEM_CLASSNAME}
            />
          );
        return item.kind === "folder" ? (
          <DraggableFolderRow
            key={`${item.kind}-${item.node_id}`}
            folder={item.folder}
            isPending={item.pending}
            openFolders={openFolders}
            parentNodeId={parentNodeId}
            setFolderOpen={setFolderOpen}
          />
        ) : (
          <DraggablePageRow
            key={`${item.kind}-${item.node_id}`}
            page={item.page}
            parentNodeId={parentNodeId}
          />
        );
      })}

      {treeData.isFetchingNextPage ? (
        <AppSidebarPageItemSkeleton className={DEFAULT_TREE_ITEM_CLASSNAME} />
      ) : null}

      {treeData.hasNextPage ? (
        <SidebarMenuSubItem
          className={cn(DEFAULT_TREE_ITEM_CLASSNAME, "py-0")}
          aria-hidden
        >
          <div ref={treeData.loadMoreRef} className="h-px w-full" />
        </SidebarMenuSubItem>
      ) : null}
    </>
  );
}

function SidebarTree({
  expansion,
}: {
  expansion: ReturnType<typeof useSidebarExpansion>;
}) {
  const treeData = useTreeChildren({ parentNodeId: null });
  const { line, openFolders, ref } = useTreeRoot({
    ...expansion,
    fill: true,
    indent: INDENT_PX,
    parentNodeId: null,
  });
  return (
    <SidebarMenuSub
      ref={ref}
      data-shell-tree-root
      className="relative mx-0 mr-0 flex-1 gap-0 overflow-x-clip overflow-y-scroll border-none px-0"
    >
      <SidebarTreeRows
        openFolders={openFolders}
        parentNodeId={null}
        setFolderOpen={expansion.setFolderOpen}
        treeData={treeData}
      />
      <TreeDropLine as="li" at={line} />
    </SidebarMenuSub>
  );
}

export function AppSidebarPages(props: AppSidebarPagesProps) {
  const id = useWorkspaceId();
  const owner = props.owner && `${props.owner}:${id}`;
  return <WorkspacePages key={owner} {...props} owner={owner} />;
}

const WorkspacePages = ({
  defaultOpen = true,
  owner,
}: AppSidebarPagesProps) => {
  const workspaceId = useWorkspaceId();
  const pagesContentId = useId();
  const pathname = usePathname();
  const params = useParams<{
    folderId?: string;
    pageId?: string;
    workspaceId?: string;
  }>();
  const trpc = useTRPC();
  const { isMobile, state, setOpenMobile } = useSidebar();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  // Auto-expand ancestor folders on navigation. While something is dragged,
  // this can be another workspace than the one with the open page.
  const isOpenWorkspace = params.workspaceId === workspaceId;
  const { data: ancestorPath } = useQuery({
    ...trpc.tree.getAncestorPath.queryOptions({
      folder_id: params.folderId,
      page_id: params.pageId,
    }),
    enabled: isOpenWorkspace && !!(params.pageId ?? params.folderId),
  });
  const ancestorIds = (ancestorPath ?? [])
    .filter((a) => a.node_type === "folder")
    .map((a) => a.node_id);
  const expansion = useSidebarExpansion(owner, pathname, ancestorIds);
  const queryClient = useQueryClient();
  useEffect(() => {
    // Fetch only the active path's first pages. Four in flight avoids a depth waterfall
    // without warming unrelated saved folders or downloading subsequent pages.
    let cancelled = false;
    const parents: (string | null)[] = [null, ...ancestorIds];
    async function prefetchPath() {
      for (let offset = 0; offset < parents.length && !cancelled; offset += 4) {
        await Promise.all(
          parents.slice(offset, offset + 4).map((parent) =>
            queryClient.prefetchInfiniteQuery({
              ...trpc.tree.getChildrenPaginated.infiniteQueryOptions(
                getInfiniteSidebarTreeQueryOptions(parent),
                {
                  getNextPageParam: ({ nextCursor }) => nextCursor ?? undefined,
                },
              ),
              pages: 1,
              staleTime: 30_000,
            }),
          ),
        );
      }
    }
    if (ancestorPath?.length) void prefetchPath();
    return () => {
      cancelled = true;
    };
  }, [ancestorPath, queryClient, trpc, ancestorIds]);

  const collapsed = !isMobile && state === "collapsed";
  const pagesHref = `/w/${workspaceId}/pages`;
  const active = pathname === pagesHref;

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className="group/collapsible flex min-h-0 flex-1 flex-col"
    >
      <div className="journl-navigation-pages-row">
        <SidebarMenuButton
          tooltip="Pages"
          isActive={active}
          className="journl-navigation-row"
          render={
            <Link
              href={pagesHref}
              // The list loads its pages in the browser, so preloading all of
              // it never shows old content.
              prefetch
              aria-current={active ? "page" : undefined}
              onClick={() => setOpenMobile(false)}
            >
              <Files />
              <span className="group-data-[collapsible=icon]:sr-only">
                Pages
              </span>
            </Link>
          }
        />
        <CollapsibleTrigger
          aria-controls={pagesContentId}
          aria-label="Show pages"
          className="journl-navigation-row-action"
          render={<SidebarMenuAction />}
        >
          <ChevronDown
            aria-hidden
            className="transition-transform duration-200 group-not-data-[open]/collapsible:-rotate-90 motion-reduce:transition-none"
          />
        </CollapsibleTrigger>
      </div>
      {(isOpen || collapsed) && <NewTreeItemRow />}

      <CollapsibleContent
        id={pagesContentId}
        className="flex h-full min-h-0 flex-col"
      >
        <TreeMoveProvider>
          <SidebarTree expansion={expansion} />
        </TreeMoveProvider>
      </CollapsibleContent>
    </Collapsible>
  );
};
