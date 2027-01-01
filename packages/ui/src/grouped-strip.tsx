"use client";

import { Slider } from "@acme/ui/slider";
import { cn } from "cn";
import * as React from "react";

/** One turn of a mouse wheel goes one group further. */
const WHEEL_PAUSE_MS = 260;

type GroupedStripProps = Omit<
  React.ComponentProps<"div">,
  "aria-label" | "onScroll"
> & {
  /** What the dots go through, for screen readers. */
  "aria-label": string;
  /** The group to show, from 0. A swipe can show another one afterwards. */
  group: number;
  /** How many are in view at once. */
  groupSize: number;
  /** Lets it rest between two groups, while something is dragged over it. */
  free?: boolean;
  /** The element that scrolls. */
  ref?: React.RefObject<HTMLDivElement | null>;
};

/** Scroll a strip to one of its groups. */
function showGroup(
  strip: HTMLElement | null,
  group: number,
  behavior: ScrollBehavior = "smooth",
) {
  strip?.scrollTo({ behavior, left: group * strip.clientWidth });
}

/** The group that a strip shows now. */
function shownGroup(strip: HTMLElement) {
  return strip.clientWidth
    ? Math.round(strip.scrollLeft / strip.clientWidth)
    : 0;
}

/**
 * A row of small things, a group at a time. A swipe, a trackpad, the wheel and
 * the dots go through the groups. A last group that isn't full is centered.
 *
 * `--item-size` is the width of one item.
 */
function GroupedStrip({
  "aria-label": label,
  children,
  className,
  free = false,
  group,
  groupSize,
  ref,
  ...props
}: GroupedStripProps) {
  const own = React.useRef<HTMLDivElement>(null);
  const strip = ref ?? own;
  const [shown, setShown] = React.useState(0);
  const items = React.Children.toArray(children);
  const groups = Math.ceil(items.length / groupSize);
  const spare = groups > 1 ? groups * groupSize - items.length : 0;

  React.useLayoutEffect(() => {
    showGroup(strip.current, group, "instant");
  }, [group, strip]);

  React.useEffect(() => {
    const element = strip.current;
    if (!element || groups < 2) return;
    let ready = 0;
    // A mouse wheel only turns one way; let it page through sideways.
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))
        return;
      event.preventDefault();
      if (event.timeStamp < ready) return;
      ready = event.timeStamp + WHEEL_PAUSE_MS;
      showGroup(element, shownGroup(element) + Math.sign(event.deltaY));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [groups, strip]);

  return (
    <div
      data-slot="grouped-strip"
      // A drawer around it can't be pulled from here.
      data-base-ui-swipe-ignore
      className={cn(
        "flex min-w-0 flex-col items-center [--item-size:2rem]",
        className,
      )}
      {...props}
    >
      <div
        ref={strip}
        data-slot="grouped-strip-items"
        className={cn(
          "relative flex w-full max-w-[calc(var(--visible)*var(--item-size))] overflow-x-auto overscroll-x-contain [scrollbar-width:none]",
          !free && "snap-x snap-mandatory",
        )}
        onScroll={(event) => setShown(shownGroup(event.currentTarget))}
        style={{
          "--spare": spare / 2,
          "--visible": Math.min(groupSize, Math.max(1, items.length)),
        }}
      >
        {items.map((item, index) => (
          <div
            // The key of the child, which `toArray` keeps.
            key={React.isValidElement(item) ? item.key : index}
            className={cn(
              "shrink-0 grow-0 basis-[calc(100%/var(--visible))]",
              index % groupSize === 0 && "snap-start",
              spare > 0 &&
                index === (groups - 1) * groupSize &&
                "ml-[calc(100%/var(--visible)*var(--spare))] scroll-ml-[calc(var(--item-size)*var(--spare))]",
            )}
          >
            {item}
          </div>
        ))}
        {spare > 0 && (
          <span
            aria-hidden
            className="shrink-0 grow-0 basis-[calc(100%/var(--visible)*var(--spare))]"
          />
        )}
      </div>
      {groups > 1 && (
        <Slider
          aria-label={label}
          className="relative top-px flex h-3.5 items-center max-[701px]:top-[5px] max-[701px]:h-4.5 max-[701px]:[--dot:6px] max-[701px]:[--pitch:14px] max-[701px]:data-dragging:[--dot:8px] max-[701px]:data-dragging:[--pitch:20px]"
          max={groups - 1}
          onValueChange={(next, { reason }) => {
            const element = strip.current;
            if (!element) return;
            // A second press of a key counts from where the first one went.
            const behavior = reason === "keyboard" ? "instant" : "smooth";
            showGroup(element, Array.isArray(next) ? next[0] : next, behavior);
            setShown(shownGroup(element));
          }}
          value={shown}
          variant="dots"
        />
      )}
    </div>
  );
}

export { GroupedStrip, showGroup, shownGroup };
