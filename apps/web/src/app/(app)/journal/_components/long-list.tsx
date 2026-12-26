"use client";

import { observeElementOffset, useVirtualizer } from "@tanstack/react-virtual";
import {
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { watchFling } from "./watch-fling";

/** Rows mount this far outside the page, so their content opens before it shows. */
const MOUNT_AHEAD = 800;

/**
 * A long list that only mounts the rows near the page. What someone reads stays
 * in place while rows above it load or change height.
 *
 * @param options.estimateHeight - The height of a row until it was measured.
 * @param options.header - Content above the first row. It can change height too.
 * @param options.onLayout - Runs each time the rows got their places, before
 *   the browser shows them.
 * @param options.start - The row to open the list at.
 */
export function LongList<Row extends { key: string }>({
  children,
  estimateHeight,
  header,
  onLayout,
  rows: loaded,
  scroller,
  start,
}: {
  children: (row: Row) => ReactNode;
  estimateHeight: (row: Row) => number;
  header: ReactNode;
  onLayout: () => void;
  rows: readonly Row[];
  scroller: HTMLElement;
  start: number;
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
  const list = useVirtualizer({
    // Hold the row being read, also when others are added above it.
    anchorTo: "end",
    count: rows.length,
    estimateSize: heightOf,
    getItemKey: useCallback(
      (index: number) => rows[index]?.key ?? index,
      [rows],
    ),
    getScrollElement: () => scroller,
    initialOffset: () =>
      rows
        .slice(0, start)
        .reduce((height, _, index) => height + heightOf(index), 0),
    observeElementOffset: useCallback<typeof observeElementOffset>(
      (instance, report) => {
        const stopObserving = observeElementOffset(instance, report);
        // Without a scroll event for 150 ms the list takes a fling to be over,
        // and sets the position too early. Tell it that the page still moves.
        // It ignores a position it already has, so report one a hair away from it
        // and from the last.
        let hair = 0.01;
        const stopWatching = watchFling(scroller, {
          onChange: (isMoving) => {
            setMoving(isMoving);
            if (!isMoving) report(scroller.scrollTop, false);
          },
          onMoving: () => {
            hair = 0.03 - hair;
            report(scroller.scrollTop + hair, true);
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
  useLayoutEffect(() => {
    onLayout();
  });

  return (
    <div className="relative" style={{ height: list.getTotalSize() }}>
      <div className="absolute inset-x-0 top-0" ref={headerRef}>
        {header}
      </div>
      {list.getVirtualItems().map((item) => {
        const row = rows[item.index];
        return (
          row && (
            // Placed with `top`. A transform would also move the fixed and
            // sticky parts of an editor.
            <div
              className="absolute inset-x-0"
              data-index={item.index}
              data-row={row.key}
              key={row.key}
              ref={list.measureElement}
              style={{ top: item.start }}
            >
              {children(row)}
            </div>
          )
        );
      })}
    </div>
  );
}
