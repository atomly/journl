"use client";

import { cn } from "@acme/ui/utils";
import {
  DndContext,
  type DragStartEvent,
  useDraggable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { ChevronRight, FolderClosed, FolderOpen } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ignoreClickAfterDrag, type Point, pointOf } from "~/lib/pointer";
import {
  locateDrop,
  locateTop,
  scrollNearEdge,
  type Tree,
} from "~/lib/tree-area";
import type { TreeDrop } from "~/lib/tree-drop";
import { getDragId, isTreeDragData, type TreeDragData } from "~/lib/tree-model";
import { TreeMouseSensor, TreeTouchSensor } from "~/lib/tree-sensors";
import { TreeDragLabel } from "./tree-drag-marks";

const OPEN_FOLDER_AFTER_MS = 650;
export const SHOW_WORKSPACE_AFTER_MS = 550;

const DragContext = createContext<{
  disabled: boolean;
  draggedId: string | undefined;
  /** Folders that opened because something was held over them. */
  heldOpen: ReadonlySet<string>;
  register: (tree: Tree) => () => void;
} | null>(null);
/** Changes while the pointer moves, so only the line and the folder icons use it. */
const DropContext = createContext<(TreeDrop & { root: HTMLElement }) | null>(
  null,
);
const HeldWorkspace = createContext<{
  /** Something from a page tree is being dragged. */
  dragging: boolean;
  /** The workspace that shows soon, because its icon has something over it. */
  next: string | undefined;
}>({ dragging: false, next: undefined });

/** For the workspace icons, each marked with `data-drop-workspace`. */
export const useHeldWorkspace = () => useContext(HeldWorkspace);

function workspaceAt({ x, y }: Point) {
  return document
    .elementsFromPoint(x, y)
    .map((element) => element.closest<HTMLElement>("[data-drop-workspace]"))
    .find((element) => element)?.dataset.dropWorkspace;
}

function useTreeDrag() {
  const context = useContext(DragContext);
  if (!context) throw new Error("A page tree needs a TreeDragProvider");
  return context;
}

/**
 * Drag pages and folders around in the trees inside of it.
 *
 * Nothing in a tree moves or changes size during a drag. One line shows where
 * the item would land, and it is found again on every frame, so it stays right
 * while the tree scrolls, opens a folder or loads more rows.
 */
export function TreeDragProvider({
  children,
  disabled = false,
  onCancel,
  onDrop,
  onShowWorkspace,
  shownWorkspace,
}: {
  children: ReactNode;
  /** An earlier move is still being saved. */
  disabled?: boolean;
  /** The drag ended without a drop. */
  onCancel?: () => void;
  /** With a workspace when the drop was on its icon, before it was shown. */
  onDrop: (
    item: TreeDragData,
    drop: Pick<TreeDrop, "destination">,
    workspaceId?: string,
  ) => void;
  /** Something was held over the icon of a workspace that isn't shown. */
  onShowWorkspace?: (id: string) => void;
  shownWorkspace?: string;
}) {
  const receives = !!onShowWorkspace;
  const [dragged, setDragged] = useState<TreeDragData>();
  const [drop, setDrop] = useState<ReturnType<typeof locateDrop>>();
  const [heldOpen, setHeldOpen] = useState<ReadonlySet<string>>(new Set());
  const [overWorkspace, setOverWorkspace] = useState<string>();
  /** It was shown during this drag, so its icon also stands for its top. */
  const visited = useRef<string>(undefined);
  const trees = useRef<Tree[]>([]);
  const pointer = useRef<Point>(undefined);
  const ghost = useRef<HTMLDivElement>(null);
  const sensors = useSensors(
    useSensor(TreeMouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TreeTouchSensor, {
      activationConstraint: { delay: 300, tolerance: 8 },
    }),
  );

  const register = useCallback((tree: Tree) => {
    trees.current.push(tree);
    return () => {
      trees.current = trees.current.filter((other) => other !== tree);
    };
  }, []);
  /** Between the trees and the icons, only one can be under the pointer. */
  const find = useCallback(
    (tree: Tree, at: Point, item: TreeDragData, over: string | undefined) => {
      if (!over) return locateDrop(tree, at, item);
      return over === visited.current ? locateTop(tree, item) : undefined;
    },
    [],
  );

  useEffect(() => {
    if (!dragged) return;
    const follow = (event: Event) => {
      pointer.current = pointOf(event) ?? pointer.current;
    };
    const options = { capture: true, passive: true };
    window.addEventListener("mousemove", follow, options);
    window.addEventListener("touchmove", follow, options);
    document.documentElement.dataset.treeDragging = "";
    let frame = 0;
    const update = () => {
      const tree = trees.current.at(-1);
      const at = pointer.current;
      if (at) {
        const over = receives ? workspaceAt(at) : undefined;
        setOverWorkspace(over);
        if (tree && !over) scrollNearEdge(tree, at);
        const next = tree && find(tree, at, dragged, over);
        setDrop((previous) =>
          previous?.root === next?.root &&
          previous?.line.top === next?.line.top &&
          previous?.line.left === next?.line.left &&
          previous?.into?.nodeId === next?.into?.nodeId &&
          previous?.into?.open === next?.into?.open
            ? previous
            : next,
        );
        if (ghost.current)
          ghost.current.style.transform = `translate(${at.x}px, ${at.y}px)`;
      }
      frame = requestAnimationFrame(update);
    };
    update();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("mousemove", follow, options);
      window.removeEventListener("touchmove", follow, options);
      delete document.documentElement.dataset.treeDragging;
    };
  }, [dragged, find, receives]);

  const next = overWorkspace !== shownWorkspace ? overWorkspace : undefined;
  const show = useRef(onShowWorkspace);
  show.current = onShowWorkspace;
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(() => {
      navigator.vibrate?.(12);
      visited.current = next;
      show.current?.(next);
    }, SHOW_WORKSPACE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [next]);

  const closedFolder =
    drop?.into && !drop.into.open ? drop.into.nodeId : undefined;
  useEffect(() => {
    if (!closedFolder) return;
    const timer = setTimeout(
      () => setHeldOpen((open) => new Set([...open, closedFolder])),
      OPEN_FOLDER_AFTER_MS,
    );
    return () => clearTimeout(timer);
  }, [closedFolder]);

  const start = ({ active, activatorEvent }: DragStartEvent) => {
    const item = active.data.current;
    if (!isTreeDragData(item)) return;
    pointer.current = pointOf(activatorEvent);
    navigator.vibrate?.(50);
    ignoreClickAfterDrag();
    visited.current = undefined;
    setDragged(item);
  };
  const finish = () => {
    setDragged(undefined);
    setDrop(undefined);
    setHeldOpen(new Set());
    setOverWorkspace(undefined);
  };
  const end = () => {
    const tree = trees.current.at(-1);
    const at = pointer.current;
    // Look once more. The pointer can move after the last frame.
    const over = receives && at ? workspaceAt(at) : undefined;
    const target =
      dragged && tree && at ? find(tree, at, dragged, over) : undefined;
    finish();
    if (dragged && over && over !== shownWorkspace) {
      onDrop(dragged, { destination: { parent_node_id: null } }, over);
      return;
    }
    if (!dragged || !target) {
      onCancel?.();
      return;
    }
    // A folder that was closed stays closed, even when it now holds the page
    // on screen, whose folders would open by themselves.
    for (const id of heldOpen) tree?.setFolderOpen(id, false);
    if (target.into && !target.into.open)
      tree?.setFolderOpen(target.into.nodeId, false);
    onDrop(dragged, target);
  };

  const context = useMemo(
    () => ({
      disabled,
      draggedId: dragged?.item.nodeId,
      heldOpen,
      register,
    }),
    [disabled, dragged, heldOpen, register],
  );
  const held = useMemo(() => ({ dragging: !!dragged, next }), [dragged, next]);
  return (
    <DndContext
      id={useId()}
      autoScroll={false}
      sensors={sensors}
      onDragStart={start}
      onDragCancel={() => {
        finish();
        onCancel?.();
      }}
      onDragEnd={end}
      accessibility={{
        announcements: {
          onDragCancel: () => "Move cancelled.",
          onDragEnd: () =>
            drop
              ? `Moving ${dragged?.label || "item"}. ${drop.description}`
              : "Move cancelled.",
          onDragMove: () => drop?.description ?? "Outside the page tree.",
          onDragOver: () => undefined,
          onDragStart: ({ active }) =>
            `Picked up ${active.data.current?.label || "item"}.`,
        },
        // Outside of the layout, where it can't take up space between panels.
        container: typeof document === "undefined" ? undefined : document.body,
        screenReaderInstructions: {
          draggable:
            "Use the item's actions menu to move up, move down, or choose a folder. On touch screens, hold an item to drag.",
        },
      }}
    >
      <DragContext value={context}>
        <HeldWorkspace value={held}>
          <DropContext value={drop ?? null}>{children}</DropContext>
        </HeldWorkspace>
      </DragContext>
      {dragged &&
        createPortal(
          <TreeDragLabel ref={ghost} kind={dragged.item.kind}>
            {dragged.label || "New page"}
          </TreeDragLabel>,
          document.body,
        )}
    </DndContext>
  );
}

/**
 * Make an element a tree that things can be dropped in.
 *
 * Position the element, and end it with a `TreeDropLine` at `line`. Show the
 * folders that it returns as open. They include the ones that only opened
 * because something is held over them.
 *
 * @param tree.setFolderOpen - Keep it the same between renders.
 */
export function useTreeRoot({
  fill,
  indent,
  openFolders,
  parentNodeId,
  setFolderOpen,
}: Omit<Tree, "element"> & {
  /** The folders that are open by choice, by node ID. */
  openFolders: Readonly<Record<string, boolean>>;
}) {
  const { heldOpen, register } = useTreeDrag();
  const drop = useContext(DropContext);
  const [element, setElement] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!element) return;
    return register({
      element,
      fill,
      indent,
      parentNodeId,
      setFolderOpen,
    });
  }, [element, fill, indent, parentNodeId, register, setFolderOpen]);
  const open = useMemo(
    () => ({
      ...openFolders,
      ...Object.fromEntries(Array.from(heldOpen, (id) => [id, true])),
    }),
    [heldOpen, openFolders],
  );
  return {
    line: drop?.root === element ? drop?.line : undefined,
    openFolders: open,
    ref: setElement,
  };
}

/** Make a row draggable, and a place to drop next to or in. */
export function useTreeItem({
  disabled,
  open,
  ...data
}: TreeDragData & {
  disabled?: boolean;
  /** For folders. */
  open?: boolean;
}) {
  const drag = useTreeDrag();
  const { edgeId, item, label, parentNodeId } = data;
  const inactive = disabled || drag.disabled;
  const { attributes, listeners, setNodeRef } = useDraggable({
    data,
    disabled: inactive,
    id: getDragId(item),
  });
  return {
    /** For the part that starts a drag. */
    handleProps: inactive ? undefined : { ...attributes, ...listeners },
    isDragging: drag.draggedId === item.nodeId,
    /** For the element around the row and, for a folder, everything in it. */
    itemProps: {
      "data-tree-item": item.nodeId,
      ref: setNodeRef,
    },
    /** For the row itself, without what is nested in it. */
    rowProps: {
      "data-tree-edge": edgeId,
      "data-tree-label": label,
      "data-tree-open": item.kind === "folder" ? !!open : undefined,
      "data-tree-parent": parentNodeId ?? "",
      "data-tree-row": item.nodeId,
    },
  };
}

/** A folder, which shows an arrow to open it, or that something lands in it. */
export function TreeFolderIcon({
  className,
  nodeId,
  open,
}: {
  className?: string;
  nodeId: string;
  open: boolean;
}) {
  const landing = useContext(DropContext)?.into?.nodeId === nodeId;
  const Icon = open ? FolderOpen : FolderClosed;
  return (
    <span
      data-landing={landing || undefined}
      className={cn(
        "relative flex size-3 shrink-0 items-center justify-center data-landing:*:text-ring!",
        className,
      )}
    >
      <Icon className="size-3 shrink-0 transition-opacity duration-150 group-focus-within/folder-navigation:opacity-0 group-hover/folder-navigation:opacity-0" />
      <ChevronRight className="absolute inset-0 size-3 shrink-0 opacity-0 transition-all duration-150 group-focus-within/folder-navigation:opacity-100 group-hover/folder-navigation:opacity-100 group-data-[open]/folder-collapsible:rotate-90" />
    </span>
  );
}
