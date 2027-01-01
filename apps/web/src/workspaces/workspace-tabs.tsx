"use client";

import { Button } from "@acme/ui/button";
import { GroupedStrip, showGroup } from "@acme/ui/grouped-strip";
import { Kbd } from "@acme/ui/kbd";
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
import { type ReactNode, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { dropSpot } from "~/components/tree-drag";
import { ignoreClickAfterDrag } from "~/lib/pointer";
import { useFlipAtEdge } from "./use-flip-at-edge";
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
            onNavigate={(event) => {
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
        {shortcut && <Kbd>{shortcut.label}</Kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

/** The account's workspaces at the bottom of the sidebar. */
export function WorkspaceTabs({ children }: { children: ReactNode }) {
  return (
    <fieldset aria-label="Workspaces" className="journl-workspace-tabs">
      {children}
    </fieldset>
  );
}

export function NewWorkspaceButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      aria-label="New workspace"
      title="New workspace"
      className="size-(--tab) rounded-xs text-muted-foreground"
      onClick={onClick}
    >
      <Plus aria-hidden />
    </Button>
  );
}

/**
 * The workspaces as a row of icons, four at a time.
 *
 * Drag an icon to reorder, or focus it and press Alt with an arrow key. Hold a
 * dragged icon at either edge to carry it to the next group.
 */
export function WorkspaceStrip({
  items,
  currentId,
  onIntent,
  onSelect,
  onReorder,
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
}) {
  const [draggedId, setDraggedId] = useState<string>();
  const [preview, setPreview] = useState<string[]>();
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
  const currentGroup = Math.max(
    0,
    Math.floor(items.findIndex((item) => item.id === currentId) / GROUP),
  );
  const strip = useRef<HTMLDivElement>(null);
  const { followEdge, leaveEdge, pointerX } = useFlipAtEdge({
    groups,
    receiving,
    strip,
  });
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
    setDraggedId(undefined);
    setPreview(undefined);
  };
  const dragged = draggedId === undefined ? undefined : byId.get(draggedId);

  return (
    <DndContext
      id={dndId}
      autoScroll={false}
      sensors={sensors}
      collisionDetection={collisionDetection}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      onDragStart={({ active }) => {
        ignoreClickAfterDrag();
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
        <GroupedStrip
          ref={strip}
          aria-label="Workspace groups"
          className="flex-1 [--item-size:var(--tab)]"
          free={dragged !== undefined || receiving}
          group={currentGroup}
          groupSize={GROUP}
        >
          {shown.map((item, index) => (
            <Tab
              key={item.id}
              item={item}
              index={index}
              active={item.id === currentId}
              opening={item.id === openingId}
              onIntent={() => onIntent?.(item.id)}
              onSelect={() => onSelect(item.id)}
              onStep={(delta) => {
                const to = index + delta;
                if (to < 0 || to >= shown.length) return;
                onReorder(moved(ids, index, to));
                showGroup(strip.current, Math.floor(to / GROUP));
              }}
            />
          ))}
        </GroupedStrip>
      </TooltipProvider>
      {dragged &&
        // A drawer moves with a transform, and would take this along.
        createPortal(
          <DragOverlay dropAnimation={null} zIndex={5000}>
            <span className="journl-workspace-lifted">
              <WorkspaceIcon icon={dragged.icon} />
            </span>
          </DragOverlay>,
          document.body,
        )}
    </DndContext>
  );
}
