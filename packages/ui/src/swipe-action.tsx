"use client";

import { cn } from "cn";
import * as React from "react";

/** How far the content moves aside to show the action. */
const ACTION_WIDTH = 80;
/** A finger that moves less than this taps. */
const START_DISTANCE = 8;

type Press = {
  /** How far the content was aside when it was pressed. */
  from: number;
  pointerId: number;
  swiping: boolean;
  x: number;
  y: number;
};

type SwipeActionProps = React.ComponentProps<"div"> & {
  /** Closes the row, and keeps it closed. */
  disabled?: boolean;
  /**
   * How much of the row someone swipes over before letting go calls
   * `onFullSwipe`. 0.5 is half of it.
   *
   * @default 0.4
   */
  fullSwipeThreshold?: number;
  /** Someone let go past the threshold. Ask before you delete something. */
  onFullSwipe: () => void;
};

/**
 * A row that is swiped to the left, with a finger or a mouse, to show an action
 * behind it. A tap on the row closes it again.
 *
 * It has `data-full-swipe` while letting go would call `onFullSwipe`, so that
 * the action can show it.
 *
 * A finger can't be the only way to an action. Offer it in a menu too.
 */
function SwipeAction({
  className,
  disabled = false,
  fullSwipeThreshold = 0.4,
  onFullSwipe,
  style,
  ...props
}: SwipeActionProps) {
  const [offset, setOffset] = React.useState(0);
  const [swiping, setSwiping] = React.useState(false);
  const [full, setFull] = React.useState(false);
  const press = React.useRef<Press | null>(null);
  const endedPress = React.useRef(false);
  if (disabled && offset > 0) setOffset(0);

  function settle(next: number) {
    press.current = null;
    setSwiping(false);
    setFull(false);
    setOffset(next);
  }

  /** The press that this event belongs to, and how far it is now. */
  function follow(event: React.PointerEvent) {
    const start = press.current;
    if (start?.pointerId !== event.pointerId) return;
    if (disabled) {
      settle(0);
      return;
    }
    const width = event.currentTarget.clientWidth;
    const moved = start.from + start.x - event.clientX;
    const aside = Math.min(width, Math.max(0, moved));
    return { aside, full: aside >= width * fullSwipeThreshold, start };
  }

  return (
    <div
      {...props}
      data-slot="swipe-action"
      // A drawer around it leaves the swipes that go sideways to this row.
      data-base-ui-swipe-ignore="x"
      data-full-swipe={full || undefined}
      data-state={offset > 0 ? "open" : "closed"}
      data-swiping={swiping || undefined}
      className={cn("relative overflow-hidden", className)}
      style={{ "--swipe-offset": `${offset}px`, ...style }}
      onPointerDown={(event) => {
        endedPress.current = false;
        if (!event.isPrimary || event.button !== 0) return;
        if (isOnAction(event.target)) return;
        press.current = {
          from: offset,
          pointerId: event.pointerId,
          swiping: false,
          x: event.clientX,
          y: event.clientY,
        };
      }}
      onPointerMove={(event) => {
        const now = follow(event);
        if (!now) return;
        const { aside, full, start } = now;
        if (!start.swiping) {
          const x = Math.abs(event.clientX - start.x);
          const y = Math.abs(event.clientY - start.y);
          if (Math.max(x, y) < START_DISTANCE) return;
          if (y >= x) {
            // It scrolls the page.
            press.current = null;
            return;
          }
          start.swiping = true;
          setSwiping(true);
          // A finger stays with what it pressed. A mouse has to be told.
          if (event.pointerType === "mouse")
            event.currentTarget.setPointerCapture(event.pointerId);
        }
        setOffset(aside);
        setFull(full);
      }}
      onPointerUp={(event) => {
        const now = follow(event);
        if (!now) return;
        const { aside, full, start } = now;
        endedPress.current = start.swiping || start.from > 0;
        if (!start.swiping) return settle(0);
        settle(!full && aside > ACTION_WIDTH / 2 ? ACTION_WIDTH : 0);
        if (full) onFullSwipe();
      }}
      onPointerCancel={(event) => {
        const start = press.current;
        if (start?.pointerId === event.pointerId) settle(start.from);
      }}
      onClickCapture={(event) => {
        if (isOnAction(event.target)) return;
        // Not every swipe ends in a click, and a keyboard's has no press.
        const belongsToPress = endedPress.current && event.detail > 0;
        endedPress.current = false;
        if (!belongsToPress && offset === 0) return;
        event.preventDefault();
        event.stopPropagation();
        if (!belongsToPress) setOffset(0);
      }}
    />
  );
}

function isOnAction(target: EventTarget) {
  return (
    target instanceof Element &&
    target.closest("[data-slot=swipe-action-reveal]") !== null
  );
}

/** The action behind the row. It grows with a swipe that goes further. */
function SwipeActionReveal({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="swipe-action-reveal"
      className={cn(
        "in-data-[state=closed]:invisible absolute inset-y-0 right-0 flex w-[max(5rem,var(--swipe-offset))] items-center justify-end overflow-hidden",
        className,
      )}
      {...props}
    />
  );
}

/** What the row shows until someone swipes. */
function SwipeActionContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="swipe-action-content"
      className={cn(
        "relative -translate-x-(--swipe-offset) touch-pan-y in-data-swiping:transition-none transition-transform duration-200",
        className,
      )}
      {...props}
    />
  );
}

export { SwipeAction, SwipeActionContent, SwipeActionReveal };
