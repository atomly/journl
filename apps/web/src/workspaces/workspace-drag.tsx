"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { TreeDragProvider } from "~/components/tree-drag";
import { useMoveTreeItem } from "~/hooks/use-move-tree-item";
import { useWorkspaceId } from "./navigation";
import { useMoveToWorkspace } from "./use-move-to-workspace";
import { useWorkspaces } from "./use-workspaces";

const SidebarWorkspace = createContext<{
  /** Another workspace that the sidebar shows, while the page stays open. */
  visiting: string | undefined;
  /** The page is opening the workspace that the sidebar already shows. */
  arriving: boolean;
}>({ arriving: false, visiting: undefined });

export const useSidebarWorkspace = () => useContext(SidebarWorkspace);

/**
 * Lets a dragged page or folder leave its workspace.
 *
 * Holding it over a workspace icon shows that workspace in the sidebar, to drop
 * it at a place there. The page on screen only follows after the drop, so there
 * is nothing to restore when the drag is cancelled.
 */
export function WorkspaceDragProvider({ children }: { children: ReactNode }) {
  const routeId = useWorkspaceId();
  const { list } = useWorkspaces();
  const [visit, setVisit] = useState<string>();
  const { isPending: isReordering, mutate: moveItem } = useMoveTreeItem();
  const { isPending: isMoving, move } = useMoveToWorkspace();
  const arriving = visit === routeId;
  const visiting = arriving ? undefined : visit;
  useEffect(() => {
    if (arriving) setVisit(undefined);
  }, [arriving]);
  const value = useMemo(() => ({ arriving, visiting }), [arriving, visiting]);
  return (
    <TreeDragProvider
      disabled={isReordering || isMoving || !!visiting}
      onCancel={() => setVisit(undefined)}
      onDrop={async ({ item }, { destination }, workspaceId = visiting) => {
        const to = list.find(({ id }) => id === workspaceId);
        if (!to || to.id === routeId) {
          moveItem({ destination, node_id: item.nodeId });
          return;
        }
        const moved = await move({
          destination,
          from: routeId,
          nodeId: item.nodeId,
          to,
        });
        if (!moved) setVisit(undefined);
      }}
      shownWorkspace={visiting ?? routeId}
      onShowWorkspace={(id) => setVisit(id === routeId ? undefined : id)}
    >
      <SidebarWorkspace value={value}>{children}</SidebarWorkspace>
    </TreeDragProvider>
  );
}
