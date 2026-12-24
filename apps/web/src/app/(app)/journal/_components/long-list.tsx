"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import {
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** Rows mount this far outside the page, so their content opens before it shows. */
const MOUNT_AHEAD = 800;

/**
 * A long list that only mounts the rows near the page. What someone reads stays
 * in place while rows above it load or change height.
 *
 * @param options.estimateHeight - The height of a row until it was measured.
 * @param options.header - Content above the first row. It can change height too.
 * @param options.start - The row to open the list at.
 */
export function LongList<Row extends { key: string }>({
  children,
  estimateHeight,
  header,
  rows,
  scroller,
  start,
}: {
  children: (row: Row) => ReactNode;
  estimateHeight: (row: Row) => number;
  header: ReactNode;
  rows: readonly Row[];
  scroller: HTMLElement;
  start: number;
}) {
  const headerRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const heightOf = (index: number) => {
    const row = rows[index];
    return row ? estimateHeight(row) : 0;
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
        .reduce((height, row) => height + estimateHeight(row), 0),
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
