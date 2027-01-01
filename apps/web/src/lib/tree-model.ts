import type { Folder, Page } from "@acme/db/schema";
import { isRecord } from "./is-record";
import { folderName } from "./page-and-folder-names";

export type TreeFolder = Folder & {
  edge_id: string;
  node_id: string;
  parent_node_id: string | null;
};

export type TreePage = Page & {
  edge_id: string;
  node_id: string;
  parent_node_id: string | null;
};

export type TreeItem =
  | {
      edge_id: string;
      folder: TreeFolder;
      kind: "folder";
      node_id: string;
      pending?: boolean;
      parent_node_id: string | null;
    }
  | {
      edge_id: string;
      kind: "page";
      node_id: string;
      pending?: boolean;
      page: TreePage;
      parent_node_id: string | null;
    };

export type TreeItemRef = {
  kind: "folder" | "page";
  nodeId: string;
};

export type TreeDragData = {
  edgeId: string;
  item: TreeItemRef;
  label: string;
  parentNodeId: string | null;
};

/** Whether a dragged item carries tree data, which dnd-kit does not type. */
export function isTreeDragData(data: unknown): data is TreeDragData {
  return (
    isRecord(data) &&
    typeof data.edgeId === "string" &&
    typeof data.label === "string" &&
    (data.parentNodeId === null || typeof data.parentNodeId === "string") &&
    isRecord(data.item) &&
    (data.item.kind === "folder" || data.item.kind === "page") &&
    typeof data.item.nodeId === "string"
  );
}

export function getDragId(item: TreeItemRef) {
  return `drag:${item.kind}:${item.nodeId}`;
}

/** Destination labels share one index and distinguish folders with the same name. */
export function folderDestinationLabels(
  folders: readonly {
    node_id: string | null;
    parent_node_id: string | null;
    name: string;
  }[],
) {
  const byId = new Map(folders.map((folder) => [folder.node_id, folder]));
  const labels = new Map<string, string>();
  for (const folder of folders) {
    if (!folder.node_id) continue;
    const names: string[] = [];
    const visited = new Set<string>();
    let current: string | null = folder.node_id;
    while (current && !visited.has(current)) {
      visited.add(current);
      const parent = byId.get(current);
      if (!parent) break;
      names.unshift(folderName(parent.name));
      current = parent.parent_node_id;
    }
    labels.set(folder.node_id, names.join(" / "));
  }
  return labels;
}
