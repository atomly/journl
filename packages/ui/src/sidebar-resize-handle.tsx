"use client";

import { useSidebar } from "@acme/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@acme/ui/tooltip";
import { cn } from "cn";
import * as React from "react";

const PIXELS_PER_REM = 16;
/** One press of an arrow key. */
const STEP_REM = 0.5;
/** Pulled below this part of its smallest width, the sidebar closes. */
const CLOSE_BELOW = 0.8;

type Drag = {
  moved: boolean;
  open: boolean;
  pointerId: number;
  width: number;
  x: number;
};

type SidebarResizeHandleProps = Omit<
  React.ComponentProps<"div">,
  "aria-label" | "children"
> & {
  "aria-label": string;
  /** The side of the window where the sidebar is. */
  side?: "left" | "right";
  /** All widths are in rem. */
  width: number;
  min: number;
  max: number;
  /** The width while someone drags, and the old one again if they cancel. */
  onWidthChange: (width: number) => void;
  /** The width that someone chose, to remember it. */
  onWidthCommit: (width: number) => void;
};

/**
 * The edge of a `Sidebar`: drag it to change the width, click it to close or
 * open. With the focus on it, the arrow keys, Home and End change the width.
 *
 * It goes inside the `Sidebar`, like `SidebarRail`. The width belongs to the
 * app, which gives it to `SidebarProvider` as `--sidebar-width`.
 */
function SidebarResizeHandle({
  className,
  max,
  min,
  onWidthChange,
  onWidthCommit,
  side = "left",
  width,
  ...props
}: SidebarResizeHandleProps) {
  const { open, setOpen, toggleSidebar } = useSidebar();
  const drag = React.useRef<Drag | null>(null);
  const [resizing, setResizing] = React.useState(false);
  const outwards = side === "left" ? 1 : -1;
  const clamp = (next: number) => Math.min(max, Math.max(min, next));

  function commit(next: number) {
    const rounded = Math.round(next * 1000) / 1000;
    onWidthChange(rounded);
    onWidthCommit(rounded);
  }

  function handlePointerMove(event: React.PointerEvent) {
    const start = drag.current;
    if (start?.pointerId !== event.pointerId) return;
    // Browsers also send this when the mouse stays where it is.
    if (!start.moved && Math.abs(event.clientX - start.x) < 1) return;
    start.moved = true;
    const next =
      start.width + ((event.clientX - start.x) * outwards) / PIXELS_PER_REM;
    const closes = next < min * CLOSE_BELOW;
    setOpen(!closes);
    if (!closes) onWidthChange(clamp(next));
  }

  function handlePointerUp(event: React.PointerEvent) {
    const start = drag.current;
    if (start?.pointerId !== event.pointerId) return;
    drag.current = null;
    setResizing(false);
    if (start.moved) commit(width);
    else toggleSidebar();
  }

  function cancel() {
    const start = drag.current;
    if (!start) return;
    drag.current = null;
    setResizing(false);
    onWidthChange(start.width);
    setOpen(start.open);
  }
  const onCancel = React.useEffectEvent(cancel);

  // The focus stays where it was during a drag, so Escape comes to the page.
  React.useEffect(() => {
    if (!resizing) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      onCancel();
    };
    const handleLeave = () => onCancel();
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", handleLeave);
    window.addEventListener("resize", handleLeave);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("blur", handleLeave);
      window.removeEventListener("resize", handleLeave);
    };
  }, [resizing]);

  function handleKeyDown(event: React.KeyboardEvent) {
    const next = {
      ArrowLeft: width - outwards * STEP_REM,
      ArrowRight: width + outwards * STEP_REM,
      End: max,
      Home: min,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setOpen(true);
    commit(clamp(next));
  }

  return (
    // The hint lies under the mouse while it opens. A press goes to the edge.
    <Tooltip disableHoverablePopup trackCursorAxis="y">
      <TooltipTrigger
        delay={0}
        render={
          // biome-ignore lint/a11y/useSemanticElements: a separator that people can move is not an <hr>.
          <div
            data-sidebar="resize-handle"
            data-slot="sidebar-resize-handle"
            data-resizing={resizing ? "" : undefined}
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-valuemin={min * PIXELS_PER_REM}
            aria-valuemax={max * PIXELS_PER_REM}
            aria-valuenow={width * PIXELS_PER_REM}
            onKeyDown={handleKeyDown}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = {
                moved: false,
                open,
                pointerId: event.pointerId,
                width,
                x: event.clientX,
              };
              setResizing(true);
            }}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onLostPointerCapture={cancel}
            className={cn(
              "absolute inset-y-0 z-2 w-3 cursor-col-resize touch-none after:absolute after:top-1.5 after:bottom-2.5 after:w-0.5 after:transition-colors hover:after:bg-sidebar-border/70",
              side === "left"
                ? "-right-1 after:right-1"
                : "-left-1 after:left-1",
              className,
            )}
            {...props}
          />
        }
      />
      <TooltipContent side={side === "left" ? "right" : "left"}>
        <div>
          <p>
            <span className="font-semibold">Drag</span> to resize sidebar
          </p>
          <p>
            <span className="font-semibold">Click</span> to toggle sidebar
          </p>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

export { SidebarResizeHandle };
