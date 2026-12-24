"use client";

import { toast } from "@acme/ui/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  findNodeInQueries,
  insertItem,
  removeNode,
  setTreeItemParentNodeId,
  type TreeDestination,
} from "~/trpc/cache/tree-cache";
import { getInfiniteSidebarTreeQueryOptions } from "~/trpc/options/sidebar-tree-query-options";
import { useWorkspaceClient, useWorkspaceTRPC } from "~/trpc/react";
import { sameView } from "./same-view";
import { notifyWorkspaceChanges } from "./workspace-changes";

/**
 * Says that something moved to another workspace, with a way back.
 *
 * It reads the address from `window`, not from `usePathname`. The message and
 * its buttons outlive the component that moved the item, and need the address
 * of the moment they are used.
 */
export function useWorkspaceMoved() {
  const client = useQueryClient();
  const router = useRouter();
  const trpcFor = useWorkspaceTRPC();

  /**
   * Every cached copy of what moved is out of date, in both workspaces. A
   * screen that is closing can't load what it showed any more, so only the
   * trees load again then.
   */
  async function refresh(leaving: boolean, ids: readonly string[]) {
    notifyWorkspaceChanges("content");
    await client.invalidateQueries({
      refetchType: leaving ? "none" : "active",
    });
    if (leaving)
      await Promise.all(
        ids.map((id) =>
          client.invalidateQueries({ queryKey: trpcFor(id).tree.pathKey() }),
        ),
      );
  }

  return ({
    follow = false,
    from,
    paths,
    to,
    undo,
  }: {
    /** Open the other workspace, also when nothing on screen moved. */
    follow?: boolean;
    from: string;
    /** The paths of everything that moved, starting with the item itself. */
    paths: readonly string[];
    to: { id: string; name: string };
    undo: () => Promise<unknown>;
  }) => {
    const { pathname, search } = window.location;
    const before = pathname + search;
    /** The address in the other workspace, when what is open just moved. */
    const follows = (from: string, to: string) => {
      const path = paths.find(
        (path) => window.location.pathname === `/w/${from}${path}`,
      );
      return path && `/w/${to}${path}`;
    };
    const next =
      follows(from, to.id) ??
      (follow
        ? sameView({ pathname, search: new URLSearchParams(search) }, to.id)
        : undefined);
    const leaving = !!next;
    if (next) router.push(next);
    void refresh(leaving, [from, to.id]);

    const [first] = paths;
    const id = toast.add({
      actionProps: {
        children: "Undo",
        onClick: async () => {
          toast.close(id);
          try {
            await undo();
          } catch {
            toast.add({
              description: "Couldn’t move it back. Please move it yourself.",
              priority: "high",
              type: "error",
            });
            return;
          }
          const back = leaving ? before : follows(to.id, from);
          if (back) router.push(back);
          void refresh(!!back, [from, to.id]);
        },
      },
      data:
        leaving || !first
          ? undefined
          : {
              secondaryAction: {
                children: "Open",
                onClick: () => {
                  toast.close(id);
                  router.push(`/w/${to.id}${first}`);
                },
              },
            },
      title: `Moved to ${to.name}`,
      type: "success",
    });
  };
}

export type WorkspaceMove = {
  nodeId: string;
  from: string;
  to: { id: string; name: string };
  destination: TreeDestination;
  /** Open the other workspace, also when nothing on screen moved. */
  follow?: boolean;
};

/**
 * Moves a page, or a folder with its contents, to a place in another
 * workspace.
 *
 * Both trees show the move at once. The address only changes when it is saved,
 * because the moved page can't open in its new workspace before that.
 */
export function useMoveToWorkspace() {
  const client = useQueryClient();
  const trpcFor = useWorkspaceTRPC();
  const clientFor = useWorkspaceClient();
  const announce = useWorkspaceMoved();
  const { isPending, mutateAsync } = useMutation({
    mutationFn: ({
      from,
      ...move
    }: Pick<WorkspaceMove, "destination" | "from" | "nodeId"> & {
      workspaceId: string;
    }) => clientFor(from).workspace.move.mutate(move),
  });

  function showMoved({ destination, from, nodeId, to }: WorkspaceMove) {
    const queryFilter =
      trpcFor(from).tree.getChildrenPaginated.infiniteQueryFilter();
    const item = findNodeInQueries({
      nodeId,
      queryClient: client,
      queryFilter,
    });
    if (!item) return;
    removeNode({ nodeId, queryClient: client, queryFilter });
    const queryKey = trpcFor(to.id).tree.getChildrenPaginated.infiniteQueryKey(
      getInfiniteSidebarTreeQueryOptions(destination.parent_node_id),
    );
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

  return {
    isPending,
    /** @returns Whether it moved. */
    async move(move: WorkspaceMove) {
      const { destination, follow, from, nodeId, to } = move;
      const trees = [from, to.id].map((id) => trpcFor(id).tree.pathKey());
      await Promise.all(
        trees.map((queryKey) => client.cancelQueries({ queryKey })),
      );
      showMoved(move);
      try {
        const { paths, previous } = await mutateAsync({
          destination,
          from,
          nodeId,
          workspaceId: to.id,
        });
        announce({
          follow,
          from,
          paths,
          to,
          undo: () =>
            mutateAsync({
              destination: previous,
              from: to.id,
              nodeId,
              workspaceId: from,
            }),
        });
        return true;
      } catch {
        for (const queryKey of trees)
          void client.invalidateQueries({ queryKey });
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
