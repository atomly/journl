"use client";

import { Button, buttonVariants } from "@acme/ui/button";
import { cn } from "@acme/ui/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Ellipsis, FileText, Folder } from "lucide-react";
import Link from "next/link";
import { Fragment, useState, useSyncExternalStore } from "react";
import { usePageTitles } from "~/components/editor/use-page-title";
import { CrumbSeparator } from "~/components/ui/crumb-separator";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { folderName, pageName } from "~/lib/page-and-folder-names";
import { findLoadedPath, getLoadedTreeItems } from "~/trpc/cache/tree-cache";
import { useTRPC } from "~/trpc/react";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import {
  CrumbSkeleton,
  CurrentCrumb,
  crumbTrigger,
  RouteMenu,
} from "./header-crumbs";

/** Two folders fit in the line. Deeper paths, and phones, open a menu. */
const MAX_FOLDERS = 2;

/** The title as it is typed, before it is saved. */
function useEditedTitle() {
  const agent = useJournlAgent();
  return useSyncExternalStore(
    agent.subscribe,
    () => {
      const view = agent.getView();
      return view.name === "page" && agent.getEditors().has(`page:${view.id}`)
        ? view.title
        : null;
    },
    () => null,
  );
}

/** The path that the sidebar already shows, until the server has answered. */
function useLoadedPath(id: string | undefined) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const titles = usePageTitles();
  return () =>
    findLoadedPath({
      id,
      items: getLoadedTreeItems({
        queryClient,
        queryFilter: trpc.tree.getChildrenPaginated.infiniteQueryFilter(),
      }),
    })?.map((item) => ({
      node_id: item.node_id,
      node_type: item.kind,
      ...(item.kind === "page"
        ? { id: item.page.id, name: titles.savedTitle(item.page).title }
        : { id: item.folder.id, name: item.folder.name }),
    }));
}

/** The folders that lead to the open page or folder, then its own name. */
export function TreeCrumbs({
  pageId,
  folderId,
}: {
  pageId?: string;
  folderId?: string;
}) {
  const workspaceId = useWorkspaceId();
  const trpc = useTRPC();
  const mobile = useIsMobile();
  const editedTitle = useEditedTitle();
  const [open, setOpen] = useState(false);
  const openId = pageId ?? folderId;
  const loadedPath = useLoadedPath(openId);
  const { data: path = [], isLoading } = useQuery({
    ...trpc.tree.getAncestorPath.queryOptions({
      folder_id: folderId,
      page_id: pageId,
    }),
    placeholderData: loadedPath,
  });
  const nameOf = (item: (typeof path)[number]) => {
    if (item.node_type === "folder") return folderName(item.name);
    return pageName(
      item.id === pageId ? (editedTitle ?? item.name) : item.name,
    );
  };
  // The folders come before the name, so a name alone would move later.
  if (isLoading) return <CrumbSkeleton />;
  const here = path.at(-1);
  const name = here ? nameOf(here) : (editedTitle ?? "");
  const folders = path.slice(0, -1);

  const menu = (trigger: React.ReactElement) => (
    <RouteMenu
      open={open}
      onOpenChange={setOpen}
      title="Path"
      trigger={trigger}
    >
      {path.map((item) => {
        const page = item.node_type === "page";
        const active = item.id === openId;
        const Icon = page ? FileText : Folder;
        return (
          <Link
            key={item.node_id}
            href={`/w/${workspaceId}/${page ? "pages" : "folders"}/${item.id}`}
            aria-current={active ? "page" : undefined}
            className={cn(
              buttonVariants({ size: "sm", variant: "ghost" }),
              "h-auto min-h-9 pointer-coarse:min-h-11 w-full justify-start gap-2.5 whitespace-normal px-2.5 py-1.5 text-left aria-[current=page]:bg-secondary aria-[current=page]:font-semibold",
            )}
            onClick={() => setOpen(false)}
          >
            <Icon aria-hidden className="text-muted-foreground" />
            <span className="wrap-anywhere min-w-0 flex-1">{nameOf(item)}</span>
            {active && <Check aria-hidden className="text-muted-foreground" />}
          </Link>
        );
      })}
    </RouteMenu>
  );

  if (mobile)
    return folders.length ? (
      menu(crumbTrigger(name, `${name}, show path`))
    ) : (
      <CurrentCrumb>{name}</CurrentCrumb>
    );
  const collapsed = folders.length > MAX_FOLDERS;
  return (
    <>
      {collapsed && (
        <>
          {menu(
            <Button
              variant="ghost"
              aria-label="Show path"
              className="size-8 shrink-0 rounded-lg p-0 text-muted-foreground"
            >
              <Ellipsis />
            </Button>,
          )}
          <CrumbSeparator />
        </>
      )}
      {folders.slice(collapsed ? -1 : 0).map((folder) => (
        <Fragment key={folder.node_id}>
          <Link
            href={`/w/${workspaceId}/folders/${folder.id}`}
            className="min-w-8 shrink-[3] truncate rounded-sm text-muted-foreground hover:text-foreground"
          >
            {nameOf(folder)}
          </Link>
          <CrumbSeparator />
        </Fragment>
      ))}
      <CurrentCrumb>{name}</CurrentCrumb>
    </>
  );
}
