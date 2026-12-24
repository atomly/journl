"use client";

import { cn } from "@acme/ui/utils";
import {
  DndContext,
  type DragStartEvent,
  useDraggable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { ChevronRight, FileText, FolderClosed, FolderOpen } from "lucide-react";
import {
  createContext,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { findTreeDrop, readTreeRows, type TreeDrop } from "~/lib/tree-drop";
import { getDragId, isTreeDragData, type TreeDragData } from "~/lib/tree-model";
import { TreeMouseSensor, TreeTouchSensor } from "~/lib/tree-sensors";

const CLICK_AFTER_DRAG_MS = 200;
const OPEN_FOLDER_AFTER_MS = 650;
/** How far outside the tree the pointer can be and still point at its edge. */
const SLACK = { bottom: 12, side: 16, top: 36 };
/** Close to an edge of the scroller, the tree scrolls under the pointer. */
const SCROLL = { edge: 26, step: 4 };

type Point = { x: number; y: number };

function pointOf(event: Event): Point | undefined {
  const at =
    "touches" in event && event instanceof TouchEvent
      ? event.touches[0]
      : event instanceof MouseEvent
        ? event
        : undefined;
  return at && { x: at.clientX, y: at.clientY };
}

type Tree = {
  element: HTMLElement;
  /** How much further in each level of folders starts. */
  indent: number;
  /** The folder it shows, or `null` for the whole workspace. */
  parentNodeId: string | null;
  setFolderOpen: (nodeId: string, open: boolean) => void;
  /** The empty space below it still belongs to it. */
  fill?: boolean;
};

const DragContext = createContext<{
  disabled: boolean;
  draggedId: string | undefined;
  /** Folders that opened because something was held over them. */
  heldOpen: ReadonlySet<string>;
  register: (tree: Tree) => () => void;
  wasDragged: () => boolean;
} | null>(null);
/** Changes while the pointer moves, so only the line and the folder icons use it. */
const DropContext = createContext<(TreeDrop & { root: HTMLElement }) | null>(
  null,
);

function useTreeDrag() {
  const context = useContext(DragContext);
  if (!context) throw new Error("A page tree needs a TreeDragProvider");
  return context;
}

function scrollerOf(element: HTMLElement) {
  for (
    let current: HTMLElement | null = element;
    current;
    current = current.parentElement
  ) {
    if (
      current.scrollHeight > current.clientHeight &&
      /auto|scroll/.test(getComputedStyle(current).overflowY)
    )
      return current;
  }
  return document.documentElement;
}

function visibleArea(element: HTMLElement) {
  const { bottom, top } = element.getBoundingClientRect();
  return {
    bottom: Math.min(bottom, window.innerHeight),
    top: Math.max(top, 0),
  };
}

/** Where the dragged item would land in a tree, with the line inside of it. */
function locate(tree: Tree, { x, y }: Point, item: TreeDragData) {
  const { element, fill, indent, parentNodeId } = tree;
  const box = element.getBoundingClientRect();
  const area = visibleArea(scrollerOf(element));
  if (
    x < box.left - SLACK.side ||
    x > box.right + SLACK.side ||
    y < Math.max(box.top, area.top) - SLACK.top ||
    y > (fill ? area.bottom : Math.min(box.bottom + SLACK.bottom, area.bottom))
  )
    return;
  const drop = findTreeDrop({
    empty: { left: box.left + 8, top: box.top + 2 },
    indent,
    parentNodeId,
    rows: readTreeRows(element, item.item.nodeId),
    y,
  });
  return (
    drop && {
      ...drop,
      line: {
        // Positions inside an element start after its border.
        left: drop.line.left - box.left - element.clientLeft,
        top: drop.line.top - box.top - element.clientTop + element.scrollTop,
      },
      root: element,
    }
  );
}

function scrollNearEdge(tree: Tree, { x, y }: Point) {
  const box = tree.element.getBoundingClientRect();
  if (x < box.left - SLACK.side || x > box.right + SLACK.side) return;
  const scroller = scrollerOf(tree.element);
  const area = visibleArea(scroller);
  if (y > area.top - SLACK.top && y < area.top + SCROLL.edge)
    scroller.scrollTop -= SCROLL.step;
  else if (y < area.bottom && y > area.bottom - SCROLL.edge)
    scroller.scrollTop += SCROLL.step;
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
  onDrop,
}: {
  children: ReactNode;
  /** An earlier move is still being saved. */
  disabled?: boolean;
  onDrop: (item: TreeDragData, drop: TreeDrop) => void;
}) {
  const [dragged, setDragged] = useState<TreeDragData>();
  const [drop, setDrop] = useState<ReturnType<typeof locate>>();
  const [heldOpen, setHeldOpen] = useState<ReadonlySet<string>>(new Set());
  const trees = useRef<Tree[]>([]);
  const pointer = useRef<Point>(undefined);
  const ghost = useRef<HTMLDivElement>(null);
  const lastDrag = useRef(Number.NEGATIVE_INFINITY);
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
  const wasDragged = useCallback(
    () => performance.now() - lastDrag.current < CLICK_AFTER_DRAG_MS,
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
        if (tree) scrollNearEdge(tree, at);
        const next = tree && locate(tree, at, dragged);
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
  }, [dragged]);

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
    setDragged(item);
  };
  const finish = () => {
    lastDrag.current = performance.now();
    setDragged(undefined);
    setDrop(undefined);
    setHeldOpen(new Set());
  };
  const end = () => {
    const tree = trees.current.at(-1);
    // Look once more. The pointer can move after the last frame.
    const target =
      dragged && tree && pointer.current
        ? locate(tree, pointer.current, dragged)
        : undefined;
    finish();
    if (!dragged || !target) return;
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
      wasDragged,
    }),
    [disabled, dragged, heldOpen, register, wasDragged],
  );
  const Icon = dragged?.item.kind === "folder" ? FolderClosed : FileText;
  return (
    <DndContext
      autoScroll={false}
      sensors={sensors}
      onDragStart={start}
      onDragCancel={finish}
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
        screenReaderInstructions: {
          draggable:
            "Use the item's actions menu to move up, move down, or choose a folder. On touch screens, hold an item to drag.",
        },
      }}
    >
      <DragContext value={context}>
        <DropContext value={drop ?? null}>{children}</DropContext>
      </DragContext>
      {dragged &&
        createPortal(
          <div ref={ghost} aria-hidden className="journl-tree-ghost">
            <span>
              <Icon />
              <span className="truncate">{dragged.label || "New page"}</span>
            </span>
          </div>,
          document.body,
        )}
    </DndContext>
  );
}

/**
 * Make an element a tree that things can be dropped in.
 *
 * Render `line` as the last thing inside of it, and position the element.
 */
export function useTreeRoot({
  as: Tag = "div",
  fill,
  indent,
  parentNodeId,
  setFolderOpen,
}: Omit<Tree, "element"> & { as?: "div" | "li" }) {
  const { heldOpen, register } = useTreeDrag();
  const drop = useContext(DropContext);
  const [element, setElement] = useState<HTMLElement | null>(null);
  const setOpen = useRef(setFolderOpen);
  setOpen.current = setFolderOpen;
  useEffect(() => {
    if (!element) return;
    return register({
      element,
      fill,
      indent,
      parentNodeId,
      setFolderOpen: (id, open) => setOpen.current(id, open),
    });
  }, [element, fill, indent, parentNodeId, register]);
  return {
    heldOpen,
    line: drop && drop.root === element && (
      <Tag
        aria-hidden
        className="journl-tree-line"
        style={{ left: drop.line.left, top: drop.line.top }}
      />
    ),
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
      onClickCapture: (event: ReactMouseEvent) => {
        if (!drag.wasDragged()) return;
        event.preventDefault();
        event.stopPropagation();
      },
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
