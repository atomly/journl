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
import type { TreeDragData } from "~/lib/tree-model";
import type { TreeDestination } from "~/trpc/cache/tree-cache";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { useMoveToWorkspace } from "./use-move-to-workspace";
import { useWorkspaces } from "./use-workspaces";
import { SHOW_WORKSPACE_AFTER_MS } from "./workspace-tabs";

const SidebarWorkspace = createContext<{
  /** Another workspace that the sidebar shows, while the page stays open. */
  visiting: string | undefined;
  /** The page is opening the workspace that the sidebar already shows. */
  arriving: boolean;
  /** It shows soon, because its icon has something over it. */
  opening: string | undefined;
}>({ arriving: false, opening: undefined, visiting: undefined });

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
  /** The workspace whose icon has the dragged item over it. */
  const [over, setOver] = useState<string>();
  /** It showed during this drag, so its icon also stands for its top. */
  const [shown, setShown] = useState<string>();
  const { isPending: isReordering, mutate: moveItem } = useMoveTreeItem();
  const { isPending: isMoving, move } = useMoveToWorkspace();
  const arriving = visit === routeId;
  const visiting = arriving ? undefined : visit;
  useEffect(() => {
    if (arriving) setVisit(undefined);
  }, [arriving]);
  const onScreen = visiting ?? routeId;
  const opening = over === onScreen ? undefined : over;
  useEffect(() => {
    if (!opening) return;
    const timer = setTimeout(() => {
      navigator.vibrate?.(12);
      setShown(opening);
      setVisit(opening === routeId ? undefined : opening);
    }, SHOW_WORKSPACE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [opening, routeId]);

  async function drop(
    { item }: TreeDragData,
    destination: TreeDestination,
    workspaceId: string | undefined,
  ) {
    const to = list.find(({ id }) => id === workspaceId);
    if (!to || to.id === routeId) {
      setVisit(undefined);
      moveItem({ destination, node_id: item.nodeId });
      return;
    }
    const moved = await move({
      destination,
      // This is the tree they were just working in.
      follow: true,
      from: routeId,
      nodeId: item.nodeId,
      to,
    });
    if (!moved) setVisit(undefined);
  }

  const value = useMemo(
    () => ({ arriving, opening, visiting }),
    [arriving, opening, visiting],
  );
  return (
    <TreeDragProvider
      disabled={isReordering || isMoving || !!visiting}
      onCancel={() => setVisit(undefined)}
      onDrop={(item, { destination }) => void drop(item, destination, visiting)}
      onStart={() => setShown(undefined)}
      spots={{
        describe: (id) => {
          const to = list.find((workspace) => workspace.id === id);
          return to && id !== onScreen ? `Place in ${to.name}.` : undefined;
        },
        onDrop: (item, id) => {
          // It was let go where it was picked up, before going anywhere else.
          if (id === onScreen) setVisit(undefined);
          else void drop(item, { parent_node_id: null }, id);
        },
        onOver: setOver,
        top: shown,
      }}
    >
      <SidebarWorkspace value={value}>{children}</SidebarWorkspace>
    </TreeDragProvider>
  );
}
