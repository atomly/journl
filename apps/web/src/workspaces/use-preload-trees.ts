"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { savedOpenFolders } from "~/hooks/use-sidebar-expansion";
import { getInfiniteSidebarTreeQueryOptions } from "~/trpc/options/sidebar-tree-query-options";
import { useWorkspaceTRPC } from "~/trpc/react";

/** The sidebar shows this many workspaces at a time. */
const NEARBY = 4;
/** Let the page that is opening load first. */
const START_AFTER_MS = 1000;
const FRESH_MS = 30_000;
const KEEP_MS = 60 * 60 * 1000;

/**
 * Loads the page trees of other workspaces, so the sidebar can show one as
 * soon as it is chosen. A tree that is no longer fresh still shows at once and
 * then updates.
 *
 * @returns Loads the tree of one workspace, for when a switch is likely.
 */
export function usePreloadTrees({
  ids,
  current,
  owner,
}: {
  ids: string[];
  current: string | undefined;
  owner: string;
}) {
  const client = useQueryClient();
  const trpcFor = useWorkspaceTRPC();
  const preload = useCallback(
    async (id: string) => {
      const { tree } = trpcFor(id);
      const load = (parent: string | null) =>
        client.fetchInfiniteQuery({
          ...tree.getChildrenPaginated.infiniteQueryOptions(
            getInfiniteSidebarTreeQueryOptions(parent),
            { getNextPageParam: ({ nextCursor }) => nextCursor ?? undefined },
          ),
          gcTime: KEEP_MS,
          retry: false,
          staleTime: FRESH_MS,
        });
      try {
        const { pages } = await load(null);
        const open = savedOpenFolders(`${owner}:${id}`);
        await Promise.all(
          pages
            .flatMap((page) => page.items)
            .filter((item) => item.kind === "folder" && open.has(item.node_id))
            .map((item) => load(item.node_id)),
        );
      } catch {
        // The sidebar asks again, and reports a failure, once it is shown.
      }
    },
    [client, owner, trpcFor],
  );
  const nearby = ids
    .filter((id) => id !== current)
    .slice(0, NEARBY)
    .join();
  useEffect(() => {
    if (!nearby) return;
    const timer = setTimeout(() => {
      for (const id of nearby.split(",")) void preload(id);
    }, START_AFTER_MS);
    return () => clearTimeout(timer);
  }, [nearby, preload]);
  return preload;
}
