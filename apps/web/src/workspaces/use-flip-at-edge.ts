"use client";

import { showGroup, shownGroup } from "@acme/ui/grouped-strip";
import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import { pointOf } from "~/lib/pointer";

const EDGE_PX = 14;
const EDGE_DELAY_MS = 500;

/** Holding something dragged at an edge of the strip brings up the next group. */
export function useFlipAtEdge({
  groups,
  receiving,
  strip,
}: {
  groups: number;
  /** Something from outside the strip is being dragged. */
  receiving: boolean;
  strip: RefObject<HTMLElement | null>;
}) {
  const pointerX = useRef<number>(undefined);
  const edge = useRef<{ side: number; timer: ReturnType<typeof setTimeout> }>(
    undefined,
  );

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
      const next = shownGroup(element) + side;
      if (next < 0 || next >= groups) return;
      showGroup(element, next);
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
  }, [receiving, groups, strip]);

  return { followEdge, leaveEdge, pointerX };
}
