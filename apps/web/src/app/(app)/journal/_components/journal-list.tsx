"use client";

import { Button } from "@acme/ui/button";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type ListRange, Virtuoso, type VirtuosoHandle } from "react-virtuoso";
import { useAppLayout } from "~/app/_components/app-layout-provider";
import { useAssistantPanelOpen } from "~/app/(app)/@chatSidebar/_components/chat-sidebar-provider";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { addDays } from "~/lib/local-date";
import type { JournalListEntry } from "~/trpc";
import { journalFeedOptions } from "~/trpc/options/journal-entries-query-options";
import { useTRPC } from "~/trpc/react";
import { JournalCalendar } from "./journal-calendar";
import {
  JournalEntryEditor,
  JournalEntryHeader,
  JournalEntryProvider,
  JournalEntryWrapper,
} from "./journal-entry-editor";
import { JournalEntrySkeleton } from "./journal-entry-skeleton";
import { JournalGap, JournalUpcoming, MAX_GAP_BUTTONS } from "./journal-fold";
import { JournalListSkeleton } from "./journal-list-skeleton";
import {
  type JournalVisit,
  savePosition,
  useJournal,
  useJournalReading,
} from "./journal-provider";
import {
  covers,
  type JournalFeed,
  type JournalRow,
  journalRows,
  recordEntry,
} from "./journal-rows";

/** The calendar needs this much width to leave the writing its own. */
const CALENDAR_MIN_WIDTH = 800;
/** Space above the day that someone opens. */
const DAY_OFFSET = 14;
/** On phones the editor's toolbar needs that space while writing. */
const PHONE_DAY_OFFSET = 54;
/** A day counts as being read from here, just before it reaches the top. */
const READING_LINE = 110;
/** A day has arrived after half a second in its place. */
const ARRIVED_FRAMES = 30;
/** Stop trying after ten seconds, for a place that no longer exists. */
const MAX_ARRIVING_FRAMES = 600;
/** Look for a day that has been off the page for this many frames. */
const LOST_FRAMES = 10;
/** Wait for scrolling to stop before remembering the place. */
const SAVE_POSITION_MS = 100;
/** Virtuoso needs a positive index for the first row, however many are added above. */
const FIRST_INDEX = 1_000_000;

/** The journal: every day with writing in one list, and its calendar. */
export function Journal() {
  const { scrollElement } = useAppLayout();
  const { setCalendarBeside, visit } = useJournal();
  const { calendarBeside } = useJournalReading();
  const assistantOpen = useAssistantPanelOpen();
  const mobile = useIsMobile();

  useLayoutEffect(() => {
    if (!scrollElement || mobile || assistantOpen) {
      setCalendarBeside(false);
      return;
    }
    const update = () =>
      setCalendarBeside(scrollElement.clientWidth >= CALENDAR_MIN_WIDTH);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(scrollElement);
    return () => observer.disconnect();
  }, [assistantOpen, mobile, scrollElement, setCalendarBeside]);

  return (
    <div className="journal-layout" data-calendar-beside={calendarBeside}>
      {visit && scrollElement ? (
        <JournalDays scroller={scrollElement} visit={visit} />
      ) : (
        <JournalListSkeleton />
      )}
      {visit && calendarBeside && (
        <aside aria-label="Calendar">
          <JournalCalendar />
        </aside>
      )}
    </div>
  );
}

/** Loads the days around a visit, and keeps them while they still cover it. */
function JournalDays({
  scroller,
  visit,
}: {
  scroller: HTMLElement;
  visit: JournalVisit;
}) {
  const trpc = useTRPC();
  /** Days with writing that is not saved yet. They must not fold away. */
  const [drafts, setDrafts] = useState<readonly string[]>([]);
  const onDraft = useCallback(
    (date: string) =>
      setDrafts((dates) => (dates.includes(date) ? dates : [...dates, date])),
    [],
  );
  const [loaded, setLoaded] = useState({
    around: startOf(visit),
    visit: visit.id,
  });
  const feed = useInfiniteQuery({
    ...journalFeedOptions(trpc, loaded.around),
    gcTime: 0,
  });
  const onWritten = useRecordEntry(loaded.around);
  if (loaded.visit !== visit.id)
    setLoaded({
      around: covers(feed.data, visit.start.date)
        ? loaded.around
        : startOf(visit),
      visit: visit.id,
    });

  if (feed.data)
    return (
      <JournalList
        key={visit.id}
        data={feed.data}
        drafts={drafts}
        failed={
          feed.isFetchPreviousPageError
            ? "newer"
            : feed.isFetchNextPageError
              ? "older"
              : undefined
        }
        loadNewer={feed.fetchPreviousPage}
        loadOlder={feed.fetchNextPage}
        loading={feed.isFetching}
        onDraft={onDraft}
        onWritten={onWritten}
        scroller={scroller}
        visit={visit}
      />
    );
  if (feed.isPending) return <JournalListSkeleton />;
  return (
    <div className="journal-column flex min-h-full flex-col items-center justify-center gap-6 text-center">
      <div>
        <div>Sorry, something went wrong.</div>
        <div>Please try again.</div>
      </div>
      {feed.error?.message && (
        <code className="text-destructive/80 text-sm">
          Error: {feed.error.message}
        </code>
      )}
      <Button onClick={() => void feed.refetch()}>Try again</Button>
    </div>
  );
}

/** The server prepares the journal around today without knowing its date. */
function startOf(visit: JournalVisit) {
  return visit.start.date === visit.today ? null : visit.start.date;
}

function JournalList({
  data,
  drafts,
  failed,
  loading,
  loadNewer,
  loadOlder,
  onDraft,
  onWritten,
  scroller,
  visit,
}: {
  data: JournalFeed;
  drafts: readonly string[];
  failed: "newer" | "older" | undefined;
  loading: boolean;
  loadNewer: () => Promise<unknown>;
  loadOlder: () => Promise<unknown>;
  onDraft: (date: string) => void;
  onWritten: (date: string) => void;
  scroller: HTMLElement;
  visit: JournalVisit;
}) {
  const { openDay, showMonth, showUpcoming, today } = useJournal();
  const mobile = useIsMobile();
  const arrived = useRef(false);
  const [openGaps, setOpenGaps] = useState<ReadonlySet<string>>(new Set());
  const later = visit.start.date > today || visit.day > today;
  const upcoming = useUpcoming(!later);
  const rows = useMemo(
    () =>
      journalRows(data, {
        open: [today, visit.today, visit.day, ...drafts],
        until: later ? undefined : today,
      }),
    [data, drafts, later, today, visit],
  );

  // Rows that load above the first ones must not move them.
  const start = rows.findIndex((row) => row.key === visit.start.date);
  const firstIndex = FIRST_INDEX - Math.max(start, 0);
  // Today opens at the very top of the list, below the later days.
  const top = visit.start.date === today && visit.start.offset === undefined;
  const [initialRow] = useState(
    top || start < 0
      ? undefined
      : {
          align: "start" as const,
          index: start,
          offset:
            visit.start.offset ?? -(mobile ? PHONE_DAY_OFFSET : DAY_OFFSET),
        },
  );
  const list = useRef<VirtuosoHandle>(null);
  useArrival({
    date: visit.start.date,
    findRow: () =>
      list.current?.scrollToIndex({ align: "start", index: start }),
    loading,
    offset: initialRow?.offset,
    scroller,
  });
  useReadingPosition(scroller);

  const [range, setRange] = useState<ListRange>();
  const newer = data.pages[0]?.newer ?? null;
  const older = data.pages.at(-1)?.older ?? null;
  const needsNewer = newer !== null && (later || newer < today);
  useEffect(() => {
    if (!range || loading || failed) return;
    if (needsNewer && range.startIndex <= firstIndex + 1) void loadNewer();
    else if (older && range.endIndex >= firstIndex + rows.length - 2)
      void loadOlder();
  }, [
    failed,
    firstIndex,
    loadNewer,
    loadOlder,
    loading,
    needsNewer,
    older,
    range,
    rows.length,
  ]);

  function toggleGap(gap: Extract<JournalRow, { type: "gap" }>) {
    if (gap.days > MAX_GAP_BUTTONS) return showMonth(gap.to.slice(0, 7));
    setOpenGaps((open) => {
      const next = new Set(open);
      if (!next.delete(gap.key)) next.add(gap.key);
      return next;
    });
  }

  return (
    <Virtuoso
      // Virtuoso does not accept undefined for either of these.
      {...(initialRow
        ? {
            initialTopMostItemIndex: {
              ...initialRow,
              // How tall the day is shows once it is there. Until then, a place
              // further down could be past it.
              offset: Math.min(initialRow.offset, 0),
            },
          }
        : { initialItemCount: Math.min(2, rows.length) })}
      components={listParts}
      computeItemKey={(_, row) => row.key}
      context={{
        failed,
        hasEntries: data.pages.some((page) => page.entries.length > 0),
        loading,
        needsNewer,
        older: older !== null,
        onRetry: () => void (failed === "newer" ? loadNewer() : loadOlder()),
        onUpcoming: () => upcoming[0] && showUpcoming(upcoming[0]),
        today,
        upcoming,
      }}
      customScrollParent={scroller}
      data={rows}
      firstItemIndex={firstIndex}
      // Mount roughly one screen in either direction so sessions can catch
      // up before their rows appear, including when scrolling back.
      increaseViewportBy={800}
      itemContent={(_, row) =>
        row.type === "gap" ? (
          <JournalGap
            gap={row}
            onPick={openDay}
            onToggle={() => toggleGap(row)}
            open={openGaps.has(row.key)}
            today={today}
          />
        ) : (
          <JournalDay
            arriving={
              row.key !== visit.day || arrived.current
                ? undefined
                : visit.picked && !mobile
                  ? "picked"
                  : "opened"
            }
            entry={row.entry}
            onArrived={() => {
              arrived.current = true;
            }}
            onDraft={onDraft}
            onWritten={onWritten}
          />
        )
      }
      rangeChanged={setRange}
      ref={list}
    />
  );
}

function JournalDay({
  entry,
  ...editor
}: { entry: JournalListEntry } & Pick<
  ComponentProps<typeof JournalEntryEditor>,
  "arriving" | "onArrived" | "onDraft" | "onWritten"
>) {
  return (
    <JournalEntryProvider entry={entry}>
      <JournalEntryWrapper>
        {"contentReadError" in entry && entry.contentReadError ? (
          <div data-journal-content-unavailable>
            <JournalEntryHeader data-editor-heading />
            <p role="status" className="journal-day-hint">
              This entry could not be opened safely. Its saved content is
              unchanged. Other entries are still available.
            </p>
          </div>
        ) : (
          <JournalEntryEditor
            {...editor}
            previewBlocks={"blocks" in entry ? (entry.blocks ?? []) : []}
          >
            <JournalEntryHeader data-editor-heading />
          </JournalEntryEditor>
        )}
      </JournalEntryWrapper>
    </JournalEntryProvider>
  );
}

type ListContext = {
  failed: "newer" | "older" | undefined;
  hasEntries: boolean;
  loading: boolean;
  needsNewer: boolean;
  older: boolean;
  onRetry: () => void;
  onUpcoming: () => void;
  today: string;
  upcoming: readonly string[];
};

/** Stable, because Virtuoso mounts them again when they change. */
const listParts = { Footer: JournalListEnd, Header: JournalListStart };

function JournalListStart({ context }: { context: ListContext }) {
  return (
    <div className="journal-column journal-column-start">
      {context.failed === "newer" && (
        <LoadFailed {...context} label="Couldn’t load newer entries." />
      )}
      {context.upcoming.length > 0 && (
        <JournalUpcoming
          dates={context.upcoming}
          onOpen={context.onUpcoming}
          today={context.today}
        />
      )}
    </div>
  );
}

function JournalListEnd({ context }: { context: ListContext }) {
  return (
    <div className="journal-column journal-column-end">
      {context.failed === "older" ? (
        <LoadFailed {...context} label="Couldn’t load older entries." />
      ) : context.older ? (
        context.loading && <JournalEntrySkeleton className="journal-day" />
      ) : (
        context.hasEntries && <p>That’s your first entry.</p>
      )}
    </div>
  );
}

function LoadFailed({
  label,
  loading,
  onRetry,
}: Pick<ListContext, "loading" | "onRetry"> & { label: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 text-center">
      <p>{label}</p>
      <Button disabled={loading} onClick={onRetry}>
        {loading ? "Retrying…" : "Try again"}
      </Button>
    </div>
  );
}

/** The next days after today with writing. */
function useUpcoming(enabled: boolean) {
  const trpc = useTRPC();
  const { today } = useJournal();
  const { data = [] } = useQuery({
    ...trpc.journal.getDates.queryOptions({
      from: addDays(today, 1),
      limit: 2,
    }),
    enabled,
  });
  return enabled ? data : [];
}

/** Add a day to the list and the calendar once its first writing is saved. */
function useRecordEntry(around: string | null) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // The save can finish after the reader moved to another part of the journal.
  const current = useRef(around);
  current.current = around;
  return useCallback(
    async (date: string) => {
      const { queryKey } = journalFeedOptions(trpc, current.current);
      const listed = queryClient
        .getQueryData(queryKey)
        ?.pages.some((page) =>
          page.entries.some(
            (entry) => entry.date === date && "document_id" in entry,
          ),
        );
      if (listed) return;
      const entry = await queryClient.fetchQuery({
        ...trpc.journal.getByDate.queryOptions({ date }),
        staleTime: 0,
      });
      if (!("document_id" in entry)) return;
      queryClient.setQueryData(
        queryKey,
        (feed) => feed && recordEntry(feed, entry),
      );
      await queryClient.invalidateQueries({
        queryKey: trpc.journal.getDates.queryKey(),
      });
    },
    [queryClient, trpc],
  );
}

/**
 * Hold the day someone came for in its place while the days around it load.
 * Ends once it stays there, or as soon as the reader takes over.
 *
 * @param options.findRow - Scroll to roughly where the day is.
 * @param options.offset - How far the day is scrolled past the top. Undefined
 *   opens the list at its very top.
 */
function useArrival({
  date,
  findRow,
  loading,
  offset,
  scroller,
}: {
  date: string;
  findRow: () => void;
  loading: boolean;
  offset: number | undefined;
  scroller: HTMLElement;
}) {
  const latest = useRef({ findRow, loading });
  useLayoutEffect(() => {
    latest.current = { findRow, loading };
  });
  const { arriving } = useJournal();
  useLayoutEffect(() => {
    // The page keeps its scroll position between visits.
    if (offset === undefined) {
      scroller.scrollTop = 0;
      return;
    }
    arriving.current = true;
    let frameId: number;
    let frames = 0;
    let inPlace = 0;
    let lost = 0;
    let previous: number | null = null;
    const hold = () => {
      const day = findDay(scroller, date);
      const distance =
        day && Math.min(offset, day.clientHeight) - scrolledPast(scroller, day);
      // The list also moves itself when it measures a row above the day.
      // Correct only what it leaves, or the page moves twice as far.
      if (distance && distance === previous) scroller.scrollTop += distance;
      previous = distance;
      // Rows that load above can push the day off the page.
      lost = day ? 0 : lost + 1;
      if (lost && lost % LOST_FRAMES === 0) latest.current.findRow();
      // Until the text below has loaded, the page may be too short to reach it.
      inPlace = distance !== null && Math.abs(distance) < 1 ? inPlace + 1 : 0;
      frames++;
      const arrived = inPlace >= ARRIVED_FRAMES && !latest.current.loading;
      if (!arrived && frames < MAX_ARRIVING_FRAMES)
        frameId = requestAnimationFrame(hold);
      else arriving.current = false;
    };
    frameId = requestAnimationFrame(hold);
    const stop = () => {
      cancelAnimationFrame(frameId);
      arriving.current = false;
    };
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];
    for (const input of inputs)
      window.addEventListener(input, stop, { passive: true });
    return () => {
      stop();
      for (const input of inputs) window.removeEventListener(input, stop);
    };
  }, [arriving, date, offset, scroller]);
}

function findDay(scroller: HTMLElement, date: string) {
  return scroller.querySelector(`[data-journal-day="${date}"]`);
}

/** How far a day is scrolled past the top. Negative while it is below. */
function scrolledPast(scroller: HTMLElement, day: Element) {
  return scroller.getBoundingClientRect().top - day.getBoundingClientRect().top;
}

/** Follow the day being read, and remember the place for Back and reload. */
function useReadingPosition(scroller: HTMLElement) {
  const { arriving, leaving, setReading } = useJournal();
  useEffect(() => {
    let frameId: number | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      let current: { date: string; offset: number } | undefined;
      for (const day of scroller.querySelectorAll<HTMLElement>(
        "[data-journal-day]",
      )) {
        const offset = scrolledPast(scroller, day);
        if (current && offset < -READING_LINE) break;
        current = { date: day.dataset.journalDay ?? "", offset };
      }
      return current;
    };
    const save = () => {
      clearTimeout(timeoutId);
      // On the way to a day the page passes others. Those are not being read.
      if (arriving.current) return;
      const position = read();
      if (position) savePosition(position);
    };
    const onScroll = () => {
      frameId ??= requestAnimationFrame(() => {
        frameId = undefined;
        const position = arriving.current ? undefined : read();
        if (position) setReading(position.date);
      });
      clearTimeout(timeoutId);
      timeoutId = setTimeout(save, SAVE_POSITION_MS);
    };
    leaving.current = save;
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      leaving.current = undefined;
      scroller.removeEventListener("scroll", onScroll);
      clearTimeout(timeoutId);
      if (frameId !== undefined) cancelAnimationFrame(frameId);
    };
  }, [arriving, leaving, scroller, setReading]);
}
