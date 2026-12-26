"use client";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@acme/ui/tooltip";
import { cn } from "@acme/ui/utils";
import {
  type CollisionDetection,
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { Plus } from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { dropSpot } from "~/components/tree-drag";
import { pointOf } from "~/lib/pointer";
import { shortcutFor, useIsMac } from "./use-shortcuts";
import { WorkspaceIcon } from "./workspace-icon";

export type WorkspaceTab = {
  id: string;
  name: string;
  icon: string;
  href: string;
  /** See `prefetch` of `next/link`. */
  prefetch?: boolean;
};

/** A page held over an icon this long shows its workspace. */
export const SHOW_WORKSPACE_AFTER_MS = 550;
/** More icons than this in view would crowd the narrow sidebar. */
const GROUP = 4;
const EDGE_PX = 14;
const EDGE_DELAY_MS = 500;
const CLICK_AFTER_DRAG_MS = 200;

function moved(ids: string[], from: number, to: number) {
  const next = ids.filter((_, index) => index !== from);
  const id = ids[from];
  if (id !== undefined) next.splice(to, 0, id);
  return next;
}

function Tab({
  item,
  index,
  active,
  opening,
  onIntent,
  onSelect,
  onStep,
}: {
  item: WorkspaceTab;
  index: number;
  active: boolean;
  opening: boolean;
  onIntent: () => void;
  onSelect: () => void;
  onStep: (delta: 1 | -1) => void;
}) {
  const drag = useDraggable({ id: item.id });
  const drop = useDroppable({ id: item.id });
  const shortcut = shortcutFor(index, useIsMac());
  return (
    <Tooltip disabled={drag.isDragging}>
      <TooltipTrigger
        render={
          <Link
            ref={(node) => {
              drag.setNodeRef(node);
              drop.setNodeRef(node);
            }}
            {...drag.listeners}
            href={item.href}
            prefetch={item.prefetch}
            draggable={false}
            {...dropSpot(item.id)}
            aria-label={item.name}
            aria-current={active ? "true" : undefined}
            aria-keyshortcuts={shortcut?.aria}
            className={cn(
              "journl-workspace-tab",
              drag.isDragging && "opacity-30",
            )}
            onFocus={onIntent}
            onPointerEnter={onIntent}
            onClick={(event) => {
              // Let the browser open a new tab or window when it was asked to.
              if (
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              onSelect();
            }}
            onKeyDown={(event) => {
              const step = { ArrowLeft: -1, ArrowRight: 1 } as const;
              if (!event.altKey) return;
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                return;
              event.preventDefault();
              onStep(step[event.key]);
            }}
          >
            <span className="journl-workspace-tile">
              <WorkspaceIcon icon={item.icon} />
              {opening && (
                <svg aria-hidden className="journl-workspace-ring">
                  <rect
                    pathLength="100"
                    style={{
                      animationDuration: `${SHOW_WORKSPACE_AFTER_MS}ms`,
                    }}
                  />
                </svg>
              )}
            </span>
          </Link>
        }
      />
      <TooltipContent className="pointer-coarse:hidden">
        {item.name}
        {shortcut && (
          <span className="text-muted-foreground">{shortcut.label}</span>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/** Page dots. Press and slide to look through the groups, like on a phone. */
function Dots({
  count,
  current,
  onShow,
}: {
  count: number;
  current: number;
  onShow: (group: number) => void;
}) {
  const [pressed, setPressed] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const showAt = (x: number) => {
    const box = row.current?.getBoundingClientRect();
    if (!box) return;
    const group = Math.floor(((x - box.left) / box.width) * count);
    onShow(Math.max(0, Math.min(count - 1, group)));
  };
  return (
    <div className="journl-workspace-dots" data-pressed={pressed || undefined}>
      <div
        ref={row}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setPressed(true);
          showAt(event.clientX);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            showAt(event.clientX);
        }}
        onLostPointerCapture={() => setPressed(false)}
      >
        {Array.from({ length: count }, (_, group) => (
          <button
            type="button"
            key={`group-${group + 1}`}
            aria-label={`Show workspace group ${group + 1} of ${count}`}
            aria-current={group === current ? "true" : undefined}
            onClick={(event) => {
              // A pointer already chose a group when it was pressed.
              if (event.detail === 0) onShow(group);
            }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * The account's workspaces as a row of icons, four at a time.
 *
 * Drag an icon to reorder, or focus it and press Alt with an arrow key. Hold a
 * dragged icon at either edge to carry it to the next group.
 */
export function WorkspaceTabs({
  items,
  currentId,
  onIntent,
  onSelect,
  onReorder,
  onCreate,
  receiving = false,
  openingId,
}: {
  items: WorkspaceTab[];
  currentId: string | undefined;
  /** A page is being dragged, which can be held over a workspace. */
  receiving?: boolean;
  /** The workspace it is held over, until that one shows. */
  openingId?: string;
  /** The pointer or focus is on a workspace, so a switch may follow. */
  onIntent?: (id: string) => void;
  onSelect: (id: string) => void;
  onReorder: (ids: string[]) => void;
  onCreate: () => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [group, setGroup] = useState(0);
  const [draggedId, setDraggedId] = useState<string>();
  const [preview, setPreview] = useState<string[]>();
  const pointerX = useRef<number>(undefined);
  const edge = useRef<{ side: number; timer: ReturnType<typeof setTimeout> }>(
    undefined,
  );
  const lastDrag = useRef(Number.NEGATIVE_INFINITY);
  const dndId = useId();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 300, tolerance: 8 },
    }),
  );

  const byId = new Map(items.map((item) => [item.id, item]));
  const ids = preview ?? items.map((item) => item.id);
  const shown = ids.flatMap((id) => byId.get(id) ?? []);
  const groups = Math.ceil(shown.length / GROUP);
  const visible = Math.min(GROUP, Math.max(1, shown.length));
  const currentGroup = Math.max(
    0,
    Math.floor(items.findIndex((item) => item.id === currentId) / GROUP),
  );
  // A last group that isn't full still scrolls into its own view, centered.
  const spare = groups > 1 ? groups * GROUP - shown.length : 0;

  const show = (next: number, behavior: ScrollBehavior = "smooth") => {
    const element = strip.current;
    element?.scrollTo({ behavior, left: next * element.clientWidth });
  };
  const measureGroup = () => {
    const element = strip.current;
    if (element?.clientWidth)
      setGroup(Math.round(element.scrollLeft / element.clientWidth));
  };

  useLayoutEffect(() => {
    const element = strip.current;
    if (element)
      element.scrollTo({
        behavior: "instant",
        left: currentGroup * element.clientWidth,
      });
  }, [currentGroup]);

  useEffect(() => {
    const element = strip.current;
    if (!element || groups < 2) return;
    let ready = 0;
    // A mouse wheel only turns one way; let it page through sideways.
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))
        return;
      event.preventDefault();
      if (event.timeStamp < ready) return;
      ready = event.timeStamp + 260;
      element.scrollBy({
        behavior: "smooth",
        left: Math.sign(event.deltaY) * element.clientWidth,
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [groups]);

  const leaveEdge = () => {
    if (edge.current) clearTimeout(edge.current.timer);
    edge.current = undefined;
  };
  useEffect(() => () => clearTimeout(edge.current?.timer), []);
  const followEdge = () => {
    const element = strip.current;
    const x = pointerX.current;
    if (!element || x === undefined) {
      leaveEdge();
      return;
    }
    const box = element.getBoundingClientRect();
    const side = x < box.left + EDGE_PX ? -1 : x > box.right - EDGE_PX ? 1 : 0;
    if (side === (edge.current?.side ?? 0)) return;
    leaveEdge();
    if (!side) return;
    const flip = () => {
      const next = Math.round(element.scrollLeft / element.clientWidth) + side;
      if (next < 0 || next >= groups) return;
      show(next);
      edge.current = { side, timer: setTimeout(flip, EDGE_DELAY_MS * 2) };
    };
    edge.current = { side, timer: setTimeout(flip, EDGE_DELAY_MS) };
  };

  const follow = useEffectEvent(followEdge);
  useEffect(() => {
    if (!receiving || groups < 2) return;
    const onMove = (event: Event) => {
      const at = pointOf(event);
      const box = strip.current?.getBoundingClientRect();
      const over =
        at &&
        box &&
        at.y > box.top &&
        at.y < box.bottom &&
        at.x > box.left - EDGE_PX &&
        at.x < box.right + EDGE_PX;
      pointerX.current = over ? at.x : undefined;
      follow();
    };
    const options = { capture: true, passive: true };
    window.addEventListener("mousemove", onMove, options);
    window.addEventListener("touchmove", onMove, options);
    return () => {
      window.removeEventListener("mousemove", onMove, options);
      window.removeEventListener("touchmove", onMove, options);
      pointerX.current = undefined;
      follow();
    };
  }, [receiving, groups]);

  const collisionDetection: CollisionDetection = (args) => {
    pointerX.current = args.pointerCoordinates?.x;
    const box = strip.current?.getBoundingClientRect();
    // Icons in other groups are clipped, so the pointer can't be over them.
    if (
      box &&
      args.pointerCoordinates &&
      (args.pointerCoordinates.x < box.left ||
        args.pointerCoordinates.x > box.right)
    )
      return [];
    return pointerWithin(args);
  };
  const finishDrag = () => {
    leaveEdge();
    lastDrag.current = performance.now();
    setDraggedId(undefined);
    setPreview(undefined);
  };
  const dragged = draggedId === undefined ? undefined : byId.get(draggedId);

  return (
    <fieldset aria-label="Workspaces" className="journl-workspace-tabs">
      <div className="journl-workspace-strip-area">
        <DndContext
          id={dndId}
          autoScroll={false}
          sensors={sensors}
          collisionDetection={collisionDetection}
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          onDragStart={({ active }) => {
            setDraggedId(String(active.id));
            setPreview(items.map((item) => item.id));
          }}
          onDragMove={followEdge}
          onDragOver={({ active, over }) => {
            if (!over || over.id === active.id) return;
            setPreview((order) => {
              if (!order) return order;
              const from = order.indexOf(String(active.id));
              const to = order.indexOf(String(over.id));
              return from < 0 || to < 0 ? order : moved(order, from, to);
            });
          }}
          onDragCancel={finishDrag}
          onDragEnd={() => {
            finishDrag();
            if (preview?.some((id, index) => id !== items[index]?.id))
              onReorder(preview);
          }}
        >
          <TooltipProvider delay={500}>
            <div
              ref={strip}
              className="journl-workspace-strip"
              data-dragging={dragged || receiving ? "" : undefined}
              onScroll={measureGroup}
              style={{ "--visible": visible }}
            >
              {shown.map((item, index) => (
                <div
                  key={item.id}
                  className="journl-workspace-slot"
                  data-group-start={index % GROUP === 0 || undefined}
                  style={
                    spare && index === (groups - 1) * GROUP
                      ? { "--offset": spare / 2 }
                      : undefined
                  }
                >
                  <Tab
                    item={item}
                    index={index}
                    active={item.id === currentId}
                    opening={item.id === openingId}
                    onIntent={() => onIntent?.(item.id)}
                    onSelect={() => {
                      if (
                        performance.now() - lastDrag.current >
                        CLICK_AFTER_DRAG_MS
                      )
                        onSelect(item.id);
                    }}
                    onStep={(delta) => {
                      const to = index + delta;
                      if (to < 0 || to >= shown.length) return;
                      onReorder(moved(ids, index, to));
                      if (Math.floor(to / GROUP) !== group)
                        show(Math.floor(to / GROUP));
                    }}
                  />
                </div>
              ))}
              {spare > 0 && (
                <span
                  aria-hidden
                  className="journl-workspace-spacer"
                  style={{ "--offset": spare / 2 }}
                />
              )}
            </div>
          </TooltipProvider>
          <DragOverlay dropAnimation={null}>
            {dragged && (
              <span className="journl-workspace-lifted">
                <WorkspaceIcon icon={dragged.icon} />
              </span>
            )}
          </DragOverlay>
        </DndContext>
        {groups > 1 && <Dots count={groups} current={group} onShow={show} />}
      </div>
      <button
        type="button"
        className="journl-workspace-add"
        aria-label="New workspace"
        title="New workspace"
        onClick={onCreate}
      >
        <Plus aria-hidden />
      </button>
    </fieldset>
  );
}
