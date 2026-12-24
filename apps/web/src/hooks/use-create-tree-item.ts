import { createEditorId } from "@acme/better-editor/engine/id";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTransition } from "react";
import { useAppEventEmitter } from "~/components/events/app-event-context";
import { PageCreatedEvent } from "~/events/page-created-event";
import {
  findNodeInQueries,
  insertItem,
  removeNode,
  seedEmptyContainer,
  type TreeDestination,
  type TreeItem,
  updateNode,
} from "~/trpc/cache/tree-cache";
import { getInfiniteSidebarTreeQueryOptions } from "~/trpc/options/sidebar-tree-query-options";
import { useTRPC } from "~/trpc/react";
import { useWorkspaceId } from "~/workspaces/workspace-scope";

/** Adds pages and folders to one place in the tree, which shows them at once. */
export function useCreateTreeItem({
  parentNodeId,
  onStart,
  onCreated,
}: {
  parentNodeId: string | null;
  onStart?: () => void;
  onCreated?: (item: TreeItem) => void;
}) {
  const workspaceId = useWorkspaceId();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const eventEmitter = useAppEventEmitter();
  const [isStarting, startTransition] = useTransition();
  const queryFilter = trpc.tree.getChildrenPaginated.infiniteQueryFilter();

  const containerKey = (nodeId: string | null) =>
    trpc.tree.getChildrenPaginated.infiniteQueryKey(
      getInfiniteSidebarTreeQueryOptions(nodeId),
    );
  const insert = (item: TreeItem, destination: TreeDestination) =>
    insertItem({
      anchorEdgeId: destination.anchor_edge_id,
      item,
      position: destination.position,
      queryClient,
      queryKey: containerKey(destination.parent_node_id),
    });
  /** Show an item before the server has it. Its IDs are replaced afterwards. */
  const insertPending = async (
    item: TreeItem,
    destination: TreeDestination,
  ) => {
    await queryClient.cancelQueries(queryFilter);
    insert({ ...item, pending: true }, destination);
    return { pendingNodeId: item.node_id };
  };
  const replacePending = (
    pendingNodeId: string,
    item: TreeItem,
    destination: TreeDestination,
  ) => {
    const target = { nodeId: pendingNodeId, queryClient, queryFilter };
    if (findNodeInQueries(target))
      updateNode({ ...target, updater: () => item });
    else insert(item, destination);
  };
  const removePending = (pendingNodeId: string | undefined) => {
    if (pendingNodeId)
      removeNode({ nodeId: pendingNodeId, queryClient, queryFilter });
  };
  /** What the row of any new item needs, besides its page or folder. */
  const newRow = (parentId: string | null) => {
    const now = new Date().toISOString();
    const place = {
      edge_id: createEditorId(),
      node_id: createEditorId(),
      parent_node_id: parentId,
    };
    return {
      place,
      record: {
        ...place,
        created_at: now,
        id: createEditorId(),
        updated_at: now,
        user_id: "",
        workspace_id: workspaceId,
      },
    };
  };

  const folder = useMutation(
    trpc.tree.createFolder.mutationOptions<{ pendingNodeId: string }>({
      onError: (error, _variables, context) => {
        removePending(context?.pendingNodeId);
        console.error("Failed to create folder:", error);
      },
      onMutate: ({ destination, name }) => {
        const { place, record } = newRow(destination.parent_node_id);
        seedEmptyContainer({
          queryClient,
          queryKey: containerKey(place.node_id),
        });
        return insertPending(
          { ...place, folder: { ...record, name }, kind: "folder" },
          destination,
        );
      },
      onSettled: () =>
        Promise.all([
          queryClient.invalidateQueries(queryFilter),
          queryClient.invalidateQueries({ queryKey: trpc.folders.pathKey() }),
        ]),
      onSuccess: (item, { destination }, { pendingNodeId }) => {
        replacePending(pendingNodeId, item, destination);
        seedEmptyContainer({
          queryClient,
          queryKey: containerKey(item.node_id),
        });
      },
    }),
  );

  const page = useMutation(
    trpc.tree.createPage.mutationOptions<{ pendingNodeId: string }>({
      onError: (error, _variables, context) => {
        removePending(context?.pendingNodeId);
        console.error("Failed to create page:", error);
      },
      onMutate: ({ destination, title }) => {
        const { place, record } = newRow(destination.parent_node_id);
        return insertPending(
          {
            ...place,
            kind: "page",
            page: { ...record, document_id: createEditorId(), title },
          },
          destination,
        );
      },
      onSettled: () =>
        Promise.all([
          queryClient.invalidateQueries(queryFilter),
          queryClient.invalidateQueries({ queryKey: trpc.folders.pathKey() }),
          queryClient.invalidateQueries({
            queryKey: trpc.pages.getAll.pathKey(),
          }),
        ]),
      onSuccess: (item, { destination }, { pendingNodeId }) => {
        replacePending(pendingNodeId, item, destination);
        eventEmitter.buffer(
          new PageCreatedEvent({ id: item.page.id, title: item.page.title }),
        );
      },
    }),
  );

  const destination = { parent_node_id: parentNodeId };
  const start = (create: () => void) => () => {
    onStart?.();
    startTransition(create);
  };
  return {
    createFolder: start(() =>
      folder.mutate(
        { destination, name: "New folder" },
        { onSuccess: onCreated },
      ),
    ),
    createPage: start(() =>
      page.mutate({ destination, title: "" }, { onSuccess: onCreated }),
    ),
    isPending: isStarting || folder.isPending || page.isPending,
  };
}
