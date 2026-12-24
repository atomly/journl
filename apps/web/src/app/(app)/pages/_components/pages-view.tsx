"use client";

import { Skeleton } from "@acme/ui/skeleton";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { FolderClosed, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDebouncedCallback } from "use-debounce";
import { TreeMoveDialog } from "~/components/tree-move-actions";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useMoveTreeItem } from "~/hooks/use-move-tree-item";
import {
  folderDestinationLabels,
  isValidTreeDestination,
} from "~/lib/tree-model";
import { getPageListQueryOptions } from "~/trpc/options/page-list-query-options";
import { useTRPC } from "~/trpc/react";
import Link from "~/workspaces/link";
import { MoveToWorkspace } from "~/workspaces/move-to-workspace";
import { useTopLevelName } from "~/workspaces/use-workspaces";
import { AppSidebarTreeActions } from "../../@appSidebar/_components/app-sidebar-tree-actions";
import {
  type FolderTone,
  type PagesRowMove,
  PagesViewRow,
} from "./pages-view-row";

/** The approved plates keep the first two folders scannable with pastels. */
const FOLDER_TONES: readonly FolderTone[] = ["mint", "peach"];
const SKELETON_ROW_KEYS = ["one", "two", "three", "four"] as const;

export function PagesView({ tab }: { tab: "pages" | "folders" }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { setView } = useJournlAgent();
  const [search, setSearch] = useState("");
  const [committedSearch, setCommittedSearch] = useState("");
  const [moving, setMoving] = useState<PagesRowMove | null>(null);
  const focusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setView({ name: "other" });
  }, [setView]);

  const commitSearch = useDebouncedCallback((value: string) => {
    setCommittedSearch(value);
  }, 150);

  const pagesQuery = useQuery({
    ...trpc.pages.getAll.queryOptions(getPageListQueryOptions(committedSearch)),
    placeholderData: keepPreviousData,
  });
  // Folder counts come from the unfiltered list, not the visible search result.
  const allPagesQuery = useQuery(
    trpc.pages.getAll.queryOptions(getPageListQueryOptions()),
  );
  const foldersQuery = useQuery(trpc.folders.getByUser.queryOptions());

  const items = pagesQuery.data?.items ?? [];
  const folderTones = useMemo(() => {
    const tones = new Map<string, FolderTone>();
    for (const item of items) {
      const name = item.folder_name ?? "";
      if (!name || tones.has(name)) continue;
      tones.set(name, FOLDER_TONES[tones.size] ?? "neutral");
    }
    return tones;
  }, [items]);

  const { mutate: moveItem, isPending: isMovePending } = useMoveTreeItem();
  const destinations = (foldersQuery.data ?? []).flatMap((folder) =>
    folder.node_id && folder.edge_id
      ? [{ ...folder, node_id: folder.node_id }]
      : [],
  );
  const labels = folderDestinationLabels(destinations);
  const topLevel = useTopLevelName();
  const moveDestinations = [
    { label: topLevel, nodeId: null },
    ...destinations
      .filter(
        (folder) =>
          !moving ||
          isValidTreeDestination(moving.node_id, folder.node_id, destinations),
      )
      .map((folder) => ({
        label: labels.get(folder.node_id) ?? folder.name,
        nodeId: folder.node_id,
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];

  const directPageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allPagesQuery.data?.items ?? []) {
      if (item.folder_id)
        counts.set(item.folder_id, (counts.get(item.folder_id) ?? 0) + 1);
    }
    return counts;
  }, [allPagesQuery.data]);

  const showSkeletons =
    (tab === "pages" && pagesQuery.isPending && !pagesQuery.data) ||
    (tab === "folders" && foldersQuery.isPending && !foldersQuery.data);

  return (
    <section
      ref={focusRef}
      tabIndex={-1}
      aria-label="Pages"
      className="journl-pages"
      data-workspace-section
    >
      <h1 className="sr-only">{tab === "folders" ? "Folders" : "Pages"}</h1>
      <div className="journl-pages-tools">
        {tab === "pages" ? (
          <label className="journl-pages-search">
            <Search aria-hidden="true" />
            <input
              aria-label="Search by name"
              placeholder="Search by name"
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                commitSearch(event.target.value);
              }}
            />
          </label>
        ) : null}
        <span className="min-w-0 flex-1" />
        {/* Larger screens have it in the sidebar. */}
        <div className="journl-pages-new-page min-[701px]:hidden">
          <AppSidebarTreeActions
            kind="root"
            parentNodeId={null}
            triggerMode="direct-page"
          />
        </div>
      </div>
      <nav className="journl-pages-tabs" aria-label="Show">
        <Link
          href="/pages"
          className="journl-pages-tab"
          aria-current={tab === "pages" ? "page" : undefined}
        >
          Pages
        </Link>
        <Link
          href="/pages?tab=folders"
          className="journl-pages-tab"
          aria-current={tab === "folders" ? "page" : undefined}
        >
          Folders
        </Link>
      </nav>
      {tab === "pages" ? (
        <div className="journl-pages-table" role="table" aria-label="Pages">
          <div className="journl-pages-grid journl-pages-grid-head" role="row">
            <span role="columnheader">Name</span>
            <span role="columnheader">Folder</span>
            <span role="columnheader" aria-label="Actions" />
          </div>
          {showSkeletons
            ? SKELETON_ROW_KEYS.map((key) => (
                <div
                  key={`skeleton-${key}`}
                  className="journl-pages-grid"
                  role="row"
                  aria-hidden="true"
                >
                  <span role="cell">
                    <Skeleton className="h-5 w-48" />
                  </span>
                  <span role="cell">
                    <Skeleton className="h-5 w-20" />
                  </span>
                  <span role="cell" />
                </div>
              ))
            : null}
          {items.map((page) => (
            <PagesViewRow
              key={page.id}
              page={page}
              tone={folderTones.get(page.folder_name ?? "") ?? "neutral"}
              onMoveToFolder={setMoving}
            />
          ))}
          {pagesQuery.isError && !items.length ? (
            <div className="journl-pages-grid" role="row">
              <span role="cell" className="journl-pages-meta">
                <span role="status">
                  Couldn’t load pages. Please try again.
                </span>
              </span>
            </div>
          ) : null}
          {!showSkeletons && !pagesQuery.isError && !items.length ? (
            <div className="journl-pages-grid" role="row">
              <span role="cell" className="journl-pages-meta">
                <span role="status">
                  {committedSearch
                    ? `No pages match “${committedSearch}”.`
                    : "No pages yet. Create your first page."}
                </span>
              </span>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="journl-pages-table" role="table" aria-label="Folders">
          <div className="journl-pages-grid journl-pages-grid-head" role="row">
            <span role="columnheader">Folder</span>
            <span role="columnheader">Pages</span>
            <span role="columnheader" aria-label="Actions" />
          </div>
          {showSkeletons
            ? SKELETON_ROW_KEYS.map((key) => (
                <div
                  key={`skeleton-${key}`}
                  className="journl-pages-grid"
                  role="row"
                  aria-hidden="true"
                >
                  <span role="cell">
                    <Skeleton className="h-5 w-48" />
                  </span>
                  <span role="cell">
                    <Skeleton className="h-5 w-16" />
                  </span>
                  <span role="cell" />
                </div>
              ))
            : null}
          {(foldersQuery.data ?? []).map((folder) => {
            const count = directPageCounts.get(folder.id) ?? 0;
            return (
              <div
                key={folder.id}
                className="journl-pages-grid journl-pages-row"
                role="row"
              >
                <div role="cell" className="journl-pages-name">
                  <Link href={`/folders/${folder.id}`}>
                    <FolderClosed aria-hidden="true" />
                    <strong className="truncate">
                      {folder.name || "New folder"}
                    </strong>
                  </Link>
                </div>
                <div role="cell">
                  <span className="journl-pages-meta">
                    {count === 0
                      ? "No pages"
                      : `${count} ${count === 1 ? "page" : "pages"}`}
                  </span>
                </div>
                <span role="cell" />
              </div>
            );
          })}
          {!showSkeletons &&
          !foldersQuery.isError &&
          !foldersQuery.data?.length ? (
            <div className="journl-pages-grid" role="row">
              <span role="cell" className="journl-pages-meta">
                <span role="status">No folders yet.</span>
              </span>
            </div>
          ) : null}
        </div>
      )}
      <TreeMoveDialog
        workspaceAction={
          moving && (
            <MoveToWorkspace
              key={moving.node_id}
              label={moving.label}
              nodeId={moving.node_id}
              onMoved={() => setMoving(null)}
              disabled={isMovePending}
            />
          )
        }
        open={!!moving}
        onOpenChange={(open) => {
          if (!open) setMoving(null);
        }}
        finalFocus={focusRef}
        itemLabel={moving?.label ?? "page"}
        currentParentNodeId={moving?.parent_node_id ?? null}
        pending={isMovePending || foldersQuery.isPending}
        destinations={moveDestinations}
        onMove={(parentId) => {
          if (!moving) return;
          moveItem(
            {
              destination: { parent_node_id: parentId, position: "after" },
              node_id: moving.node_id,
            },
            {
              onSuccess: () => {
                setMoving(null);
                void queryClient.invalidateQueries({
                  queryKey: trpc.pages.getAll.pathKey(),
                });
              },
            },
          );
        }}
      />
    </section>
  );
}
