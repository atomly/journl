"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { pointOf } from "~/lib/pointer";

const EDGE_PX = 14;
const EDGE_DELAY_MS = 500;

/**
 * Scrolls a row of icons one group at a time: with the wheel, from the dots, or
 * by holding something dragged at either edge.
 */
export function useGroupedStrip({
  groups,
  currentGroup,
  receiving,
}: {
  groups: number;
  currentGroup: number;
  /** Something from outside the strip is being dragged. */
  receiving: boolean;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [group, setGroup] = useState(0);
  const pointerX = useRef<number>(undefined);
  const edge = useRef<{ side: number; timer: ReturnType<typeof setTimeout> }>(
    undefined,
  );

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

  const pointTo = useEffectEvent((x: number | undefined) => {
    pointerX.current = x;
    followEdge();
  });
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
      pointTo(over ? at.x : undefined);
    };
    const options = { capture: true, passive: true };
    window.addEventListener("mousemove", onMove, options);
    window.addEventListener("touchmove", onMove, options);
    return () => {
      window.removeEventListener("mousemove", onMove, options);
      window.removeEventListener("touchmove", onMove, options);
      pointTo(undefined);
    };
  }, [receiving, groups]);

  return { followEdge, group, leaveEdge, measureGroup, pointerX, show, strip };
}
