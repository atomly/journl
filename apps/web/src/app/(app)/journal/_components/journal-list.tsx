"use client";

import { Button } from "@acme/ui/button";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  type ComponentProps,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAppLayout } from "~/app/_components/app-layout-provider";
import { useAssistantPanelOpen } from "~/app/(app)/@chatSidebar/_components/chat-sidebar-provider";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { addDays } from "~/lib/local-date";
import type { JournalListEntry } from "~/trpc";
import { journalFeedOptions } from "~/trpc/options/journal-entries-query-options";
import { useTRPC } from "~/trpc/react";
import { AnchoredRow, useHeldPlace } from "./anchored-list";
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
/** Load more this far before the reader gets there. */
const LOAD_AHEAD = 1600;
/** Wait for scrolling to stop before remembering the place. */
const SAVE_POSITION_MS = 100;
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

  const start = rows.findIndex((row) => row.key === visit.start.date);
  // Today opens at the very top of the list, below the later days.
  const top = visit.start.date === today && visit.start.offset === undefined;
  const [first] = useState(() => ({
    offset:
      top || start < 0
        ? undefined
        : (visit.start.offset ?? -(mobile ? PHONE_DAY_OFFSET : DAY_OFFSET)),
    row: rows[Math.max(start, 0)]?.key,
  }));
  const list = useRef<HTMLDivElement>(null);
  const { arriving } = useJournal();
  useArrival({
    date: visit.start.date,
    firstDay: rows[0]?.key,
    loading,
    offset: first.offset,
    scroller,
  });
  useHeldPlace(scroller, list, arriving);
  useReadingPosition(scroller);

  const newer = data.pages[0]?.newer ?? null;
  const older = data.pages.at(-1)?.older ?? null;
  const needsNewer = newer !== null && (later || newer < today);
  const before = useRef<HTMLDivElement>(null);
  const after = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (loading || failed) return;
    // A new observer reports once the browser has placed the last rows, so
    // rows that just loaded count.
    const observer = new IntersectionObserver(
      (entries) => {
        const near = entries.filter((entry) => entry.isIntersecting);
        if (near.length === 0) return;
        observer.disconnect();
        if (near.some((entry) => entry.target === before.current))
          void loadNewer();
        else void loadOlder();
      },
      { root: scroller, rootMargin: `${LOAD_AHEAD}px 0px` },
    );
    if (needsNewer && before.current) observer.observe(before.current);
    if (older && after.current) observer.observe(after.current);
    return () => observer.disconnect();
  }, [failed, loadNewer, loadOlder, loading, needsNewer, older, scroller]);

  function toggleGap(gap: Extract<JournalRow, { type: "gap" }>) {
    if (gap.days > MAX_GAP_BUTTONS) return showMonth(gap.to.slice(0, 7));
    setOpenGaps((open) => {
      const next = new Set(open);
      if (!next.delete(gap.key)) next.add(gap.key);
      return next;
    });
  }

  const context: ListContext = {
    failed,
    hasEntries: data.pages.some((page) => page.entries.length > 0),
    loading,
    older: older !== null,
    onRetry: () => void (failed === "newer" ? loadNewer() : loadOlder()),
    onUpcoming: () => upcoming[0] && showUpcoming(upcoming[0]),
    today,
    upcoming,
  };
  return (
    <div data-journal-list ref={list}>
      <div ref={before}>
        <JournalListStart {...context} />
      </div>
      {rows.map((row) =>
        row.type === "gap" ? (
          <div data-row={row.key} key={row.key}>
            <JournalGap
              gap={row}
              onPick={openDay}
              onToggle={() => toggleGap(row)}
              open={openGaps.has(row.key)}
              today={today}
            />
          </div>
        ) : (
          <AnchoredRow
            estimatedHeight={estimateHeight(row.entry)}
            key={row.key}
            mounted={row.key === first.row}
            rowKey={row.key}
            scroller={scroller}
          >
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
          </AnchoredRow>
        ),
      )}
      <div ref={after}>
        <JournalListEnd {...context} />
      </div>
    </div>
  );
}

/** Roughly how tall a day will be: its heading, and two lines for each block. */
function estimateHeight(entry: JournalListEntry) {
  return 120 + 54 * ("blocks" in entry ? (entry.blocks?.length ?? 0) : 0);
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
  older: boolean;
  onRetry: () => void;
  onUpcoming: () => void;
  today: string;
  upcoming: readonly string[];
};

function JournalListStart(context: ListContext) {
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

function JournalListEnd(context: ListContext) {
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
 * Open the list at a day, and hold that day in its place while the days around
 * it load. Do the same for the first day once others load above it. The browser
 * can't hold a place at the very top of the page, or right after a jump.
 *
 * @param options.firstDay - The first day of the list.
 * @param options.offset - How far the day is scrolled past the top. Undefined
 *   opens the list at its very top.
 */
function useArrival({
  date,
  firstDay,
  loading,
  offset,
  scroller,
}: {
  date: string;
  firstDay: string | undefined;
  loading: boolean;
  offset: number | undefined;
  scroller: HTMLElement;
}) {
  const latest = useRef(loading);
  useLayoutEffect(() => {
    latest.current = loading;
  });
  const { arriving } = useJournal();
  const release = useRef<() => void>(undefined);
  const hold = useCallback(
    (day: string, place: number) => {
      release.current?.();
      release.current = holdDay(scroller, day, place, arriving, latest);
    },
    [arriving, scroller],
  );
  useLayoutEffect(() => {
    // The page keeps its scroll position between visits.
    if (offset === undefined) scroller.scrollTop = 0;
    else hold(date, offset);
    return () => release.current?.();
  }, [date, hold, offset, scroller]);

  const previous = useRef(firstDay);
  useLayoutEffect(() => {
    const day = previous.current;
    previous.current = firstDay;
    if (!day || !firstDay || day === firstDay || scroller.scrollTop > 0) return;
    // The new first day is now where the other one was.
    const row = scroller.querySelector(`[data-row="${firstDay}"]`);
    if (row) hold(day, scrolledPast(scroller, row));
  }, [firstDay, hold, scroller]);
}

/**
 * Hold a day in place until it stays there by itself, or until the reader takes
 * over.
 *
 * @param offset - How far the day is scrolled past the top.
 * @returns A function that stops holding.
 */
function holdDay(
  scroller: HTMLElement,
  date: string,
  offset: number,
  arriving: RefObject<boolean>,
  loading: RefObject<boolean>,
) {
  arriving.current = true;
  let frameId: number;
  let frames = 0;
  let inPlace = 0;
  const hold = () => {
    const day = scroller.querySelector(`[data-row="${date}"]`);
    const distance =
      day && Math.min(offset, day.clientHeight) - scrolledPast(scroller, day);
    if (distance) scroller.scrollTop += distance;
    // Until the text below has loaded, the page may be too short to reach it.
    inPlace = distance !== null && Math.abs(distance) < 1 ? inPlace + 1 : 0;
    frames++;
    const arrived = inPlace >= ARRIVED_FRAMES && !loading.current;
    if (!arrived && frames < MAX_ARRIVING_FRAMES)
      frameId = requestAnimationFrame(hold);
    else arriving.current = false;
  };
  hold();
  const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];
  const stop = () => {
    cancelAnimationFrame(frameId);
    arriving.current = false;
    for (const input of inputs) window.removeEventListener(input, stop);
  };
  for (const input of inputs)
    window.addEventListener(input, stop, { passive: true });
  return stop;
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
