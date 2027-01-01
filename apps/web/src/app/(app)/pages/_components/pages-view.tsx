"use client";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@acme/ui/input-group";
import { TableCell } from "@acme/ui/table";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { FolderClosed, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDebouncedCallback } from "use-debounce";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { folderName } from "~/lib/page-and-folder-names";
import { getPageListQueryOptions } from "~/trpc/options/page-list-query-options";
import { useTRPC } from "~/trpc/react";
import { type MovingItem, TreeMovePicker } from "~/workspaces/tree-move-picker";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { NewPageButton } from "../../@appSidebar/_components/new-tree-item";
import { PagesTable, PagesTableRow } from "./pages-table";
import { type FolderTone, PagesViewRow } from "./pages-view-row";

/** The approved plates keep the first two folders scannable with pastels. */
const FOLDER_TONES: readonly FolderTone[] = ["mint", "peach"];

export function PagesView({ tab }: { tab: "pages" | "folders" }) {
  const workspaceId = useWorkspaceId();
  const trpc = useTRPC();
  const { setView } = useJournlAgent();
  const [search, setSearch] = useState("");
  const [committedSearch, setCommittedSearch] = useState("");
  const [moving, setMoving] = useState<{
    anchor: Element | null;
    item: MovingItem;
  }>();
  const [isMoveOpen, setIsMoveOpen] = useState(false);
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
    // Writing and renaming happen on other screens and change this list.
    refetchOnMount: "always",
  });
  // Folder counts come from the unfiltered list, not the visible search result.
  const allPagesQuery = useQuery({
    ...trpc.pages.getAll.queryOptions(getPageListQueryOptions()),
    refetchOnMount: "always",
  });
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

  const directPageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allPagesQuery.data?.items ?? []) {
      if (item.folder_id)
        counts.set(item.folder_id, (counts.get(item.folder_id) ?? 0) + 1);
    }
    return counts;
  }, [allPagesQuery.data]);

  const pagesMessage = () => {
    if (items.length || pagesQuery.isPending) return;
    if (pagesQuery.isError) return "Couldn’t load pages. Please try again.";
    return committedSearch
      ? `No pages match “${committedSearch}”.`
      : "No pages yet. Create your first page.";
  };
  const foldersMessage = () => {
    if (foldersQuery.data?.length || foldersQuery.isPending) return;
    return foldersQuery.isError
      ? "Couldn’t load folders. Please try again."
      : "No folders yet.";
  };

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
          <InputGroup className="w-45 max-[701px]:h-11 max-[701px]:w-auto max-[701px]:flex-1">
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              aria-label="Search by name"
              placeholder="Search by name"
              type="search"
              className="text-xs max-[701px]:text-base"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                commitSearch(event.target.value);
              }}
            />
          </InputGroup>
        ) : null}
        {/* Larger screens have it in the sidebar. */}
        <div className="journl-pages-new-page ml-auto min-[701px]:hidden">
          <NewPageButton />
        </div>
      </div>
      <nav className="journl-pages-tabs" aria-label="Show">
        <Link
          href={`/w/${workspaceId}/pages`}
          className="journl-pages-tab"
          aria-current={tab === "pages" ? "page" : undefined}
        >
          Pages
        </Link>
        <Link
          href={`/w/${workspaceId}/pages?tab=folders`}
          className="journl-pages-tab"
          aria-current={tab === "folders" ? "page" : undefined}
        >
          Folders
        </Link>
      </nav>
      {tab === "pages" ? (
        <PagesTable
          label="Pages"
          columns={["Name", "Folder"]}
          pending={pagesQuery.isPending}
          message={pagesMessage()}
        >
          {items.map((page) => (
            <PagesViewRow
              key={page.id}
              page={page}
              tone={folderTones.get(page.folder_name ?? "") ?? "neutral"}
              onMove={(item, anchor) => {
                setMoving({ anchor, item });
                setIsMoveOpen(true);
              }}
            />
          ))}
        </PagesTable>
      ) : (
        <PagesTable
          label="Folders"
          columns={["Folder", "Pages"]}
          pending={foldersQuery.isPending}
          message={foldersMessage()}
        >
          {foldersQuery.data?.map((folder) => {
            const count = directPageCounts.get(folder.id) ?? 0;
            return (
              <PagesTableRow key={folder.id}>
                <TableCell className="journl-pages-name">
                  <Link href={`/w/${workspaceId}/folders/${folder.id}`}>
                    <FolderClosed aria-hidden="true" />
                    <strong className="truncate">
                      {folderName(folder.name)}
                    </strong>
                  </Link>
                </TableCell>
                <TableCell colSpan={2} className="journl-pages-meta">
                  {count === 0
                    ? "No pages"
                    : `${count} ${count === 1 ? "page" : "pages"}`}
                </TableCell>
              </PagesTableRow>
            );
          })}
        </PagesTable>
      )}
      {moving && (
        <TreeMovePicker
          key={moving.item.node_id}
          anchor={moving.anchor}
          listRef={focusRef}
          item={moving.item}
          onOpenChange={setIsMoveOpen}
          open={isMoveOpen}
          side="bottom"
        />
      )}
    </section>
  );
}
