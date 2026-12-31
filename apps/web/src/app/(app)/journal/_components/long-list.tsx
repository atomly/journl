"use client";

import {
  elementScroll,
  observeElementOffset,
  useVirtualizer,
  type Virtualizer,
} from "@tanstack/react-virtual";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { watchFling } from "./watch-fling";

/** Rows mount this far outside the page, so their content opens before it shows. */
const MOUNT_AHEAD = 800;
/** The first row has arrived after half a second in its place. */
const ARRIVED_FRAMES = 30;
/** Stop trying after ten seconds, for a place that no longer exists. */
const MAX_ARRIVING_FRAMES = 600;

/** The row that a list opens at, and how far it is scrolled past the top. */
export type ListStart = { key: string; offset: number };

/**
 * A long list that only mounts the rows near the page. What someone reads stays
 * in place while rows above it load or change height.
 *
 * @param options.arriving - True while the list holds the row it opened at.
 * @param options.estimateHeight - The height of a row until it was measured.
 * @param options.movedByList - Counts how far the list moved the page by itself.
 * @param options.header - Content above the first row. It can change height too.
 * @param options.loading - More rows are on their way.
 * @param options.start - Without it, the list opens at its very top.
 */
export function LongList<Row extends { key: string }>({
  arriving,
  children,
  estimateHeight,
  header,
  movedByList,
  loading,
  rows: loaded,
  scroller,
  start,
}: {
  arriving: RefObject<boolean>;
  children: (row: Row) => ReactNode;
  estimateHeight: (row: Row) => number;
  header: ReactNode;
  movedByList: RefObject<number>;
  loading: boolean;
  rows: readonly Row[];
  scroller: HTMLElement;
  start: ListStart | undefined;
}) {
  // Rows that load above a moving page wait until it stops. Making room for them
  // sets the scroll position, which iOS ignores during a fling.
  const [moving, setMoving] = useState(false);
  const [rows, setRows] = useState(loaded);
  if (rows !== loaded && !(moving && rows[0]?.key !== loaded[0]?.key))
    setRows(loaded);

  const headerRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  // Whole pixels, like the heights that the list measures. Safari only scrolls
  // to whole pixels, so correcting a fraction would move the text.
  const heightOf = (index: number) => {
    const row = rows[index];
    return row ? Math.round(estimateHeight(row)) : 0;
  };
  const report = useRef<Parameters<typeof observeElementOffset>[1]>(undefined);
  const list = useVirtualizer({
    // Hold the row being read, also when others are added above it.
    anchorTo: "end",
    count: rows.length,
    // Without this, rows are drawn over each other for a moment when one of them
    // turns out to be taller than its estimate.
    directDomUpdates: true,
    // A transform would also move the fixed and sticky parts of an editor.
    directDomUpdatesMode: "position",
    estimateSize: heightOf,
    getItemKey: useCallback(
      (index: number) => rows[index]?.key ?? index,
      [rows],
    ),
    getScrollElement: () => scroller,
    initialOffset: () =>
      rows
        .slice(0, Math.max(0, indexOf(rows, start)))
        .reduce((height, _, index) => height + heightOf(index), 0),
    observeElementOffset: useCallback<typeof observeElementOffset>(
      (instance, onOffset) => {
        report.current = onOffset;
        const stopObserving = observeElementOffset(instance, onOffset);
        // Without a scroll event for 150 ms the list takes a fling to be over,
        // and sets the position too early. Tell it that the page still moves.
        // It ignores a position it already has, so report one a hair away from it
        // and from the last.
        let hair = 0.01;
        const stopWatching = watchFling(scroller, {
          onChange: (isMoving) => {
            setMoving(isMoving);
            if (!isMoving) onOffset(scroller.scrollTop, false);
          },
          onMoving: () => {
            hair = 0.03 - hair;
            onOffset(scroller.scrollTop + hair, true);
          },
        });
        return () => {
          stopObserving?.();
          stopWatching();
        };
      },
      [scroller],
    ),
    paddingStart: headerHeight,
    // A number of rows says little: a day has one line or a hundred.
    rangeExtractor: ({ count, endIndex, startIndex }) => {
      let [first, last] = [startIndex, endIndex];
      for (let ahead = 0; first > 0 && ahead < MOUNT_AHEAD; )
        ahead += heightOf(--first);
      for (let ahead = 0; last < count - 1 && ahead < MOUNT_AHEAD; )
        ahead += heightOf(++last);
      return Array.from({ length: last - first + 1 }, (_, row) => first + row);
    },
    // Below zero, the list never counts as at its end. A chat would stay there
    // while its rows grow.
    scrollEndThreshold: -1,
    scrollToFn: (offset, options, instance) => {
      const before = scroller.scrollTop;
      elementScroll(offset, options, instance);
      movedByList.current += scroller.scrollTop - before;
    },
  });
  // The rule of the list itself, without its exception: a row above that changes
  // height again would move the text while someone scrolls up.
  list.shouldAdjustScrollPositionOnItemSizeChange = (row, _, instance) => {
    const top = instance.scrollOffset ?? 0;
    const measured = instance.itemSizeCache.has(row.key);
    return measured ? row.end <= top : row.start < top;
  };

  const atTop = useRef(true);
  useLayoutEffect(() => {
    const element = headerRef.current;
    if (!element) return;
    const measure = () => {
      atTop.current = scroller.scrollTop <= 0;
      setHeaderHeight(element.offsetHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [scroller]);
  // At the very top, show the header instead of holding the first row.
  useLayoutEffect(() => {
    if (atTop.current) scroller.scrollTop = 0;
  }, [headerHeight, scroller]);
  // Comes last: the effects above, and those of the list, set the scroll too.
  useHoldStart({
    arriving,
    list,
    loading,
    movedByList,
    onScroll: () => report.current?.(scroller.scrollTop, false),
    rows,
    scroller,
    start,
  });

  return (
    <div className="relative" ref={list.containerRef}>
      <div className="absolute inset-x-0 top-0" ref={headerRef}>
        {header}
      </div>
      {list.getVirtualItems().map((item) => {
        const row = rows[item.index];
        return (
          row && (
            <div
              className="absolute inset-x-0"
              data-index={item.index}
              data-row={row.key}
              key={row.key}
              ref={list.measureElement}
            >
              {children(row)}
            </div>
          )
        );
      })}
    </div>
  );
}

function indexOf(rows: readonly { key: string }[], start?: ListStart) {
  return rows.findIndex((row) => row.key === start?.key);
}

/**
 * Hold the row that the list opens at in its place, in every frame, until it
 * stays there by itself or the reader takes over.
 *
 * @param options.onScroll - Tells the list that its position changed.
 */
function useHoldStart({
  arriving,
  movedByList,
  list,
  loading,
  onScroll,
  rows,
  scroller,
  start,
}: {
  arriving: RefObject<boolean>;
  movedByList: RefObject<number>;
  list: Virtualizer<HTMLElement, Element>;
  loading: boolean;
  onScroll: () => void;
  rows: readonly { key: string }[];
  scroller: HTMLElement;
  start: ListStart | undefined;
}) {
  const isLoading = useEffectEvent(() => loading);
  /** Returns whether the row was in its place already. */
  const hold = useEffectEvent(() => {
    const row = list.measurementsCache[indexOf(rows, start)];
    if (!start || !row) return false;
    // A place inside a long row only exists once its text is there.
    const top = row.start + Math.min(start.offset, row.size);
    const before = scroller.scrollTop;
    if (Math.abs(before - top) < 1) return true;
    scroller.scrollTop = top;
    movedByList.current += scroller.scrollTop - before;
    // The browser reports this only in the next frame. Until then, the list
    // would mount the rows around its old position, and go back there when a
    // row changes height.
    onScroll();
    return false;
  });
  useLayoutEffect(() => {
    if (!start) return;
    arriving.current = true;
    let frames = 0;
    let inPlace = 0;
    const watch = () => {
      // Until the text below has loaded, the page may be too short to reach it.
      inPlace = hold() ? inPlace + 1 : 0;
      frames++;
      const arrived = inPlace >= ARRIVED_FRAMES && !isLoading();
      if (!arrived && frames < MAX_ARRIVING_FRAMES)
        frameId = requestAnimationFrame(watch);
      else arriving.current = false;
    };
    let frameId = requestAnimationFrame(watch);
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];
    const stop = () => {
      cancelAnimationFrame(frameId);
      arriving.current = false;
      for (const input of inputs) window.removeEventListener(input, stop);
    };
    for (const input of inputs)
      window.addEventListener(input, stop, { passive: true });
    return stop;
  }, [arriving, start]);
  useLayoutEffect(() => {
    if (arriving.current) hold();
  });
}
