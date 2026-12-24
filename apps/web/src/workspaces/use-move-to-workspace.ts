"use client";

import { toast } from "@acme/ui/toast";
import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  findNodeInQueries,
  insertItem,
  removeNode,
  setTreeItemParentNodeId,
  type TreeChildrenInfiniteData,
  type TreeDestination,
} from "~/trpc/cache/tree-cache";
import { getInfiniteSidebarTreeQueryOptions } from "~/trpc/options/sidebar-tree-query-options";
import { useWorkspaceClient, useWorkspaceTRPC } from "~/trpc/react";
import { switchWorkspacePath, withinWorkspace, workspacePath } from "./paths";
import { notifyWorkspaceChanges } from "./workspace-changes";

type Trees = ReturnType<ReturnType<typeof useWorkspaceTRPC>>;

const childrenKey = (trpc: Trees, parentNodeId: string | null) =>
  trpc.tree.getChildrenPaginated.infiniteQueryKey(
    getInfiniteSidebarTreeQueryOptions(parentNodeId),
  );

/** Where something is now, as a place it can be moved back to. */
export function currentPlace(
  client: QueryClient,
  trpc: Trees,
  nodeId: string,
): TreeDestination | undefined {
  const item = findNodeInQueries({
    nodeId,
    queryClient: client,
    queryFilter: trpc.tree.getChildrenPaginated.infiniteQueryFilter(),
  });
  if (!item) return;
  const siblings = client
    .getQueryData<TreeChildrenInfiniteData>(
      childrenKey(trpc, item.parent_node_id),
    )
    ?.pages.flatMap((page) => page.items);
  const index = siblings?.findIndex((other) => other.node_id === nodeId) ?? -1;
  if (index < 0) return;
  const previous = siblings?.[index - 1];
  return {
    parent_node_id: item.parent_node_id,
    ...(previous && {
      anchor_edge_id: previous.edge_id,
      position: "after" as const,
    }),
  };
}

export type WorkspaceMove = {
  nodeId: string;
  from: string;
  to: { id: string; name: string };
  destination: TreeDestination;
};

/**
 * Moves a page, or a folder with its contents, to a place in another
 * workspace, and says so with a way back.
 *
 * Both trees show the move at once. The address only changes when it is saved,
 * because the moved page can't open in its new workspace before that.
 */
export function useMoveToWorkspace() {
  const client = useQueryClient();
  const router = useRouter();
  const trpcFor = useWorkspaceTRPC();
  const clientFor = useWorkspaceClient();
  const { isPending, mutateAsync } = useMutation({
    mutationFn: ({ destination, from, nodeId, to }: WorkspaceMove) =>
      clientFor(from).workspace.move.mutate({
        destination,
        nodeId,
        workspaceId: to.id,
      }),
  });

  function showMoved({ destination, from, nodeId, to }: WorkspaceMove) {
    const source = trpcFor(from);
    const queryFilter = source.tree.getChildrenPaginated.infiniteQueryFilter();
    const item = findNodeInQueries({
      nodeId,
      queryClient: client,
      queryFilter,
    });
    if (!item) return;
    removeNode({ nodeId, queryClient: client, queryFilter });
    const queryKey = childrenKey(trpcFor(to.id), destination.parent_node_id);
    // A tree that isn't loaded yet gets the item from the server.
    if (client.getQueryData(queryKey))
      insertItem({
        anchorEdgeId: destination.anchor_edge_id,
        item: setTreeItemParentNodeId(item, destination.parent_node_id),
        position: destination.position,
        queryClient: client,
        queryKey,
      });
  }

  /** Every cached copy of what moved is out of date, in both workspaces. */
  async function refresh(...ids: string[]) {
    // A screen that is closing can't load what it showed any more.
    await client.invalidateQueries({ refetchType: "none" });
    await Promise.all(
      ids.map((id) =>
        client.invalidateQueries({ queryKey: trpcFor(id).tree.pathKey() }),
      ),
    );
  }

  async function undo(move: WorkspaceMove, href: string) {
    try {
      await mutateAsync(move);
      notifyWorkspaceChanges("content");
      void refresh(move.from, move.to.id);
      router.push(href);
    } catch {
      toast.add({
        description: "Couldn’t move it back. Please move it yourself.",
        priority: "high",
        type: "error",
      });
    }
  }

  return {
    isPending,
    /** @returns Whether it moved. */
    async move(move: WorkspaceMove) {
      const { from, nodeId, to } = move;
      const place = currentPlace(client, trpcFor(from), nodeId);
      const { pathname, search } = window.location;
      await client.cancelQueries({ queryKey: trpcFor(from).tree.pathKey() });
      await client.cancelQueries({ queryKey: trpcFor(to.id).tree.pathKey() });
      showMoved(move);
      try {
        const { paths } = await mutateAsync(move);
        notifyWorkspaceChanges("content");
        const open = withinWorkspace(pathname);
        router.push(
          paths.includes(open)
            ? workspacePath(open, to.id)
            : switchWorkspacePath(pathname + search, to.id),
        );
        void refresh(from, to.id);
        toast.add({
          actionProps: place && {
            children: "Undo",
            onClick: () =>
              void undo(
                {
                  destination: place,
                  from: to.id,
                  nodeId,
                  to: { id: from, name: "" },
                },
                pathname + search,
              ),
          },
          title: `Moved to ${to.name}`,
          type: "success",
        });
        return true;
      } catch {
        void refresh(from, to.id);
        toast.add({
          description: "Couldn’t move this. Please try again.",
          priority: "high",
          type: "error",
        });
        return false;
      }
    },
  };
}
