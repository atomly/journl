"use client";

import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";

/** Rows mount this far outside the page, so their editors open before they show. */
const MOUNT_AHEAD = 800;
/** Scrolling has stopped once the page has not moved for this long. */
const SETTLED_MS = 150;

/**
 * One row of a long list. It mounts its content only near the page, and keeps
 * the height of that content while it is away.
 *
 * Rows stay in the normal flow of the page. That lets the browser hold what
 * someone reads in place when a row above it changes height, also while the
 * page still glides on a phone. See `useHeldPlace` for browsers that do not.
 *
 * @param options.estimatedHeight - The height until the content was measured.
 * @param options.mounted - Mount at once, for the rows that show first.
 */
export function AnchoredRow({
  children,
  estimatedHeight,
  mounted,
  rowKey,
  scroller,
}: {
  children: ReactNode;
  estimatedHeight: number;
  mounted: boolean;
  rowKey: string;
  scroller: HTMLElement;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(mounted);
  const [height, setHeight] = useState(estimatedHeight);
  useEffect(() => {
    if (!row.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        setNear(entry.isIntersecting);
        if (!entry.isIntersecting) setHeight(entry.boundingClientRect.height);
      },
      { root: scroller, rootMargin: `${MOUNT_AHEAD}px 0px` },
    );
    observer.observe(row.current);
    return () => observer.disconnect();
  }, [scroller]);
  return (
    <div data-row={rowKey} ref={row}>
      {/* The height goes on a child. The browser stops holding the page in
          place when the size of the row it holds on to is set directly. */}
      {near ? children : <div style={{ height }} />}
    </div>
  );
}

/**
 * Hold what someone reads in place, for browsers without scroll anchoring.
 * Safari has it from version 27.
 *
 * On an iPhone, setting the scroll position stops a page that still glides. So
 * the list moves by a margin until the page has stopped, and then swaps that
 * margin for the scroll position.
 *
 * @param options.paused - True while something else decides the scroll position.
 */
export function useHeldPlace(
  scroller: HTMLElement,
  list: RefObject<HTMLElement | null>,
  paused: RefObject<boolean>,
) {
  useEffect(() => {
    const element = list.current;
    if (!element || CSS.supports("overflow-anchor", "auto")) return;
    let held: { place: number; target: Element }[] = [];
    let owed = 0;
    let touching = false;
    let moving: ReturnType<typeof setTimeout> | undefined;

    // Scrolling does not change this place, only a change above it does. It is
    // measured from the document: the page itself moves up when the header of
    // the app hides, and the window moves when the keyboard opens.
    const placeOf = (target: Element) =>
      target.getBoundingClientRect().top -
      document.documentElement.getBoundingClientRect().top +
      scroller.scrollTop;
    const hold = () => {
      held = [];
      if (scroller.scrollTop <= 0) return;
      const top = scroller.getBoundingClientRect().top;
      const row = [...element.querySelectorAll("[data-row]")].find(
        (target) => target.getBoundingClientRect().bottom > top,
      );
      const block = [
        ...(row?.querySelectorAll("[data-better-editor-body]") ?? []),
      ].find((target) => target.getBoundingClientRect().bottom > top);
      // The row is still there when its editor replaces the block.
      for (const target of [block, row])
        if (target) held.push({ place: placeOf(target), target });
    };
    const settle = () => {
      moving = undefined;
      if (touching || !owed) return;
      element.style.marginTop = "";
      scroller.scrollTop += owed;
      owed = 0;
      hold();
    };
    const correct = () => {
      const anchor = held.find(({ target }) => target.isConnected);
      const moved = anchor ? placeOf(anchor.target) - anchor.place : 0;
      if (moved && !paused.current) {
        if (touching || moving !== undefined) {
          owed += moved;
          element.style.marginTop = `${-owed}px`;
        } else scroller.scrollTop += moved;
      }
      hold();
    };
    const move = () => {
      clearTimeout(moving);
      moving = setTimeout(settle, SETTLED_MS);
    };
    const onScroll = () => {
      move();
      // Rows can change just before this event, which would hide the change.
      correct();
    };
    const onTouch = (event: TouchEvent) => {
      touching = event.touches.length > 0;
      if (!touching) move();
    };
    const touches = ["touchstart", "touchend", "touchcancel"] as const;

    hold();
    const observer = new ResizeObserver(correct);
    observer.observe(element);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    for (const touch of touches)
      window.addEventListener(touch, onTouch, { passive: true });
    return () => {
      clearTimeout(moving);
      observer.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      for (const touch of touches) window.removeEventListener(touch, onTouch);
    };
  }, [list, paused, scroller]);
}
