import type {
  InfiniteData,
  QueryClient,
  QueryFilters,
  QueryKey,
} from "@tanstack/react-query";
import type { RouterOutputs } from "~/trpc";

export type TreeChildrenPage = RouterOutputs["tree"]["getChildrenPaginated"];
export type TreeItem = TreeChildrenPage["items"][number] & {
  pending?: boolean;
};
export type TreeChildrenInfiniteData = InfiniteData<TreeChildrenPage, unknown>;

export type NestedPagesPage = RouterOutputs["tree"]["getNestedPagesPaginated"];
export type NestedPageItem = NestedPagesPage["items"][number];
export type NestedPagesInfiniteData = InfiniteData<NestedPagesPage, unknown>;

export type TreeDestination = {
  anchor_edge_id?: string;
  parent_node_id: string | null;
  position?: "after" | "before";
};

export function getEmptyTreeChildrenData(): TreeChildrenInfiniteData {
  return {
    pageParams: [undefined],
    pages: [
      {
        items: [],
        nextCursor: undefined,
        resetRequired: false,
      },
    ],
  };
}

export function seedEmptyContainer({
  queryClient,
  queryKey,
}: {
  queryClient: QueryClient;
  queryKey: QueryKey;
}) {
  queryClient.setQueryData<TreeChildrenInfiniteData>(
    queryKey,
    (old) => old ?? getEmptyTreeChildrenData(),
  );
}

export function setTreeItemParentNodeId(
  item: TreeItem,
  parentNodeId: string | null,
) {
  if (item.kind === "folder") {
    return {
      ...item,
      folder: {
        ...item.folder,
        parent_node_id: parentNodeId,
      },
      parent_node_id: parentNodeId,
    };
  }

  return {
    ...item,
    page: {
      ...item.page,
      parent_node_id: parentNodeId,
    },
    parent_node_id: parentNodeId,
  };
}

export function findNodeInData({
  data,
  nodeId,
}: {
  data: TreeChildrenInfiniteData | undefined;
  nodeId: string;
}) {
  if (!data) {
    return null;
  }

  for (const page of data.pages) {
    const item = page.items.find((candidate) => candidate.node_id === nodeId);
    if (item) {
      return item;
    }
  }

  return null;
}

function insertItemInData({
  data,
  item,
  anchorEdgeId,
  position,
}: {
  data: TreeChildrenInfiniteData | undefined;
  item: TreeItem;
  anchorEdgeId?: string;
  position?: "after" | "before";
}) {
  const baseData = data ?? getEmptyTreeChildrenData();

  if (!anchorEdgeId && position === "after") {
    // The true tail is not loaded yet; refetch after saving rather than placing
    // the moved item ahead of unseen siblings or skipping them with its cursor.
    if (baseData.pages.at(-1)?.nextCursor) return baseData;
    const pages = [...baseData.pages];
    const lastPage = pages.at(-1) ?? {
      items: [],
      nextCursor: undefined,
      resetRequired: false,
    };
    pages[Math.max(0, pages.length - 1)] = {
      ...lastPage,
      items: [...lastPage.items, item],
    };
    return normalizeTreePagination({ ...baseData, pages });
  }

  if (!anchorEdgeId) {
    const [firstPage, ...restPages] = baseData.pages;

    if (!firstPage) {
      return {
        ...baseData,
        pages: [
          {
            items: [item],
            nextCursor: undefined,
            resetRequired: false,
          },
        ],
      };
    }

    return normalizeTreePagination({
      ...baseData,
      pages: [
        {
          ...firstPage,
          items: [item, ...firstPage.items],
        },
        ...restPages,
      ],
    });
  }

  let inserted = false;
  const pages = baseData.pages.map((page) => {
    if (inserted) {
      return page;
    }

    const anchorIndex = page.items.findIndex(
      (candidate) => candidate.edge_id === anchorEdgeId,
    );

    if (anchorIndex < 0) {
      return page;
    }

    const insertAt = position !== "after" ? anchorIndex : anchorIndex + 1;
    const nextItems = [...page.items];
    nextItems.splice(insertAt, 0, item);
    inserted = true;

    return {
      ...page,
      items: nextItems,
    };
  });

  if (inserted) {
    return normalizeTreePagination({
      ...baseData,
      pages,
    });
  }

  return baseData;
}

export function restartTreePagination(
  data: TreeChildrenInfiniteData,
): TreeChildrenInfiniteData {
  const resetIndex = data.pages.reduce(
    (last, page, index) => (page.resetRequired ? index : last),
    -1,
  );
  if (resetIndex <= 0) return data;
  const pages = data.pages
    .slice(resetIndex)
    .map((page) => ({ ...page, resetRequired: false }));
  return {
    pageParams: pages.map((_, index) =>
      index === 0 ? data.pageParams[0] : pages[index - 1]?.nextCursor,
    ),
    pages,
  };
}

function revisionedCursor(
  edgeId: string | undefined,
  previous: string | undefined,
) {
  const revision = previous?.split("|")[1];
  return edgeId && revision ? `${edgeId}|${revision}` : edgeId;
}

function normalizeTreePagination(
  data: TreeChildrenInfiniteData,
): TreeChildrenInfiniteData {
  const nonemptyPages = data.pages.filter((page) => page.items.length > 0);
  const sourcePages =
    nonemptyPages.length > 0 ? nonemptyPages : data.pages.slice(0, 1);
  const hasMore = data.pages.at(-1)?.nextCursor !== undefined;
  const pages = sourcePages.map((page, index) => ({
    ...page,
    nextCursor:
      index < sourcePages.length - 1 || hasMore
        ? revisionedCursor(
            page.items.at(-1)?.edge_id,
            page.nextCursor ??
              data.pages.find((source) => source.nextCursor)?.nextCursor,
          )
        : undefined,
  }));
  return {
    ...data,
    pageParams: pages.map((_, index) =>
      index === 0 ? data.pageParams[0] : pages[index - 1]?.nextCursor,
    ),
    pages,
  };
}

function removeNodeFromData({
  data,
  nodeId,
}: {
  data: TreeChildrenInfiniteData | undefined;
  nodeId: string;
}) {
  if (!data) {
    return data;
  }

  let changed = false;

  const pages = data.pages.map((page) => {
    const nextItems = page.items.filter((item) => item.node_id !== nodeId);
    if (nextItems.length !== page.items.length) {
      changed = true;
    }

    return {
      ...page,
      items: nextItems,
    };
  });

  if (!changed) {
    return data;
  }

  return normalizeTreePagination({
    ...data,
    pages,
  });
}

function updateNodeInData({
  data,
  nodeId,
  updater,
}: {
  data: TreeChildrenInfiniteData | undefined;
  nodeId: string;
  updater: (item: TreeItem) => TreeItem;
}) {
  if (!data) {
    return data;
  }

  let changed = false;
  const pages = data.pages.map((page) => {
    const items = page.items.map((item) => {
      if (item.node_id !== nodeId) {
        return item;
      }

      changed = true;
      return updater(item);
    });

    return {
      ...page,
      items,
    };
  });

  if (!changed) {
    return data;
  }

  return {
    ...data,
    pages,
  };
}

export function insertItem({
  anchorEdgeId,
  item,
  position,
  queryClient,
  queryKey,
}: {
  anchorEdgeId?: string;
  item: TreeItem;
  position?: "after" | "before";
  queryClient: QueryClient;
  queryKey: QueryKey;
}) {
  queryClient.setQueryData<TreeChildrenInfiniteData>(queryKey, (old) =>
    insertItemInData({
      anchorEdgeId,
      data: old,
      item,
      position,
    }),
  );
}

export function removeNode({
  nodeId,
  queryClient,
  queryFilter,
}: {
  nodeId: string;
  queryClient: QueryClient;
  queryFilter: QueryFilters;
}) {
  queryClient.setQueriesData<TreeChildrenInfiniteData>(queryFilter, (old) =>
    removeNodeFromData({
      data: old,
      nodeId,
    }),
  );
}

export function updateNode({
  nodeId,
  queryClient,
  queryFilter,
  updater,
}: {
  nodeId: string;
  queryClient: QueryClient;
  queryFilter: QueryFilters;
  updater: (item: TreeItem) => TreeItem;
}) {
  queryClient.setQueriesData<TreeChildrenInfiniteData>(queryFilter, (old) =>
    updateNodeInData({
      data: old,
      nodeId,
      updater,
    }),
  );
}

export function findNodeInQueries({
  nodeId,
  queryClient,
  queryFilter,
}: {
  nodeId: string;
  queryClient: QueryClient;
  queryFilter: QueryFilters;
}) {
  const queries =
    queryClient.getQueriesData<TreeChildrenInfiniteData>(queryFilter);

  for (const [, data] of queries) {
    const item = findNodeInData({
      data,
      nodeId,
    });

    if (item) {
      return item;
    }
  }

  return null;
}

export function moveNode({
  destination,
  getContainerQueryKey,
  nodeId,
  queryClient,
  queryFilter,
}: {
  destination: TreeDestination;
  getContainerQueryKey: (parentNodeId: string | null) => QueryKey;
  nodeId: string;
  queryClient: QueryClient;
  queryFilter: QueryFilters;
}) {
  const item = findNodeInQueries({
    nodeId,
    queryClient,
    queryFilter,
  });

  if (!item) {
    return null;
  }

  removeNode({
    nodeId,
    queryClient,
    queryFilter,
  });

  insertItem({
    anchorEdgeId: destination.anchor_edge_id,
    item: setTreeItemParentNodeId(item, destination.parent_node_id),
    position: destination.position,
    queryClient,
    queryKey: getContainerQueryKey(destination.parent_node_id),
  });

  return item;
}

export function getLoadedTreeItems({
  queryClient,
  queryFilter,
}: {
  queryClient: QueryClient;
  queryFilter: QueryFilters;
}) {
  const queryData =
    queryClient.getQueriesData<TreeChildrenInfiniteData>(queryFilter);
  const deduped = new Map<string, TreeItem>();

  for (const [, data] of queryData) {
    if (!data) {
      continue;
    }

    for (const page of data.pages) {
      for (const item of page.items) {
        deduped.set(item.node_id, item);
      }
    }
  }

  return [...deduped.values()];
}

/**
 * The way to a page or folder, from the top down to itself, as far as the
 * loaded lists know it.
 *
 * @returns Nothing if a part of the way has not loaded.
 */
export function findLoadedPath({
  id,
  items,
}: {
  id: string | undefined;
  items: TreeItem[];
}) {
  const path: TreeItem[] = [];
  let next = items.find(
    (item) => (item.kind === "page" ? item.page.id : item.folder.id) === id,
  );
  // Lists load at different times, so during a move they can disagree.
  while (next && !path.includes(next)) {
    path.unshift(next);
    const parentNodeId = next.parent_node_id;
    if (!parentNodeId) return path;
    next = items.find((item) => item.node_id === parentNodeId);
  }
}

export function collectDescendantNodeIds({
  items,
  rootNodeId,
}: {
  items: TreeItem[];
  rootNodeId: string;
}) {
  const childNodeIdsByParent = new Map<string, string[]>();

  for (const item of items) {
    if (!item.parent_node_id) {
      continue;
    }

    const children = childNodeIdsByParent.get(item.parent_node_id) ?? [];
    children.push(item.node_id);
    childNodeIdsByParent.set(item.parent_node_id, children);
  }

  const descendants = new Set<string>([rootNodeId]);
  const queue = [...(childNodeIdsByParent.get(rootNodeId) ?? [])];

  while (queue.length > 0) {
    const nextNodeId = queue.shift();
    if (!nextNodeId || descendants.has(nextNodeId)) {
      continue;
    }

    descendants.add(nextNodeId);
    queue.push(...(childNodeIdsByParent.get(nextNodeId) ?? []));
  }

  return descendants;
}

export function removePageFromNestedPages({
  pageId,
  queryClient,
  queryFilter,
}: {
  pageId: string;
  queryClient: QueryClient;
  queryFilter: QueryFilters;
}) {
  queryClient.setQueriesData<NestedPagesInfiniteData>(queryFilter, (old) => {
    if (!old) {
      return old;
    }

    return {
      ...old,
      pages: old.pages.map((page) => ({
        ...page,
        items: page.items.filter((item) => item.id !== pageId),
      })),
    };
  });
}
