"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAppLayout } from "~/app/_components/app-layout-provider";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { addDays } from "~/lib/local-date";
import type { JournalListEntry } from "~/trpc";
import { journalFeedOptions } from "~/trpc/options/journal-entries-query-options";
import { useTRPC } from "~/trpc/react";
import { JournalColumns } from "./journal-columns";
import {
  DaysReadAtProvider,
  JournalEntryEditor,
  JournalEntryHeader,
  JournalEntryProvider,
  JournalEntryWrapper,
} from "./journal-entry-editor";
import { JournalEntrySkeleton } from "./journal-entry-skeleton";
import { JournalGap, JournalUpcoming, MAX_GAP_BUTTONS } from "./journal-fold";
import { JournalListSkeleton } from "./journal-list-skeleton";
import { JournalLoadFailed } from "./journal-load-failed";
import {
  type JournalVisit,
  savePosition,
  useJournal,
} from "./journal-provider";
import {
  covers,
  type JournalFeed,
  type JournalRow,
  journalRows,
  recordEntry,
} from "./journal-rows";
import { type ListStart, LongList } from "./long-list";

/** Space above the day that someone opens. */
const DAY_OFFSET = 14;
/** On phones the editor's toolbar needs that space while writing. */
const PHONE_DAY_OFFSET = 54;
/** A day counts as being read from here, just before it reaches the top. */
const READING_LINE = 110;
/** Load more this far before the reader gets there. */
const LOAD_AHEAD = 1600;
/** Wait for scrolling to stop before remembering the place. */
const SAVE_POSITION_MS = 100;
/** The heading of a day, with the space around it. */
const DAY_HEADING_HEIGHT = 120;
/** A saved copy grows with the text and the number of blocks, as the day does. */
const CHARACTERS_PER_PIXEL = 5;
/** The journal: every day with writing in one list, and its calendar. */
export function Journal() {
  const { scrollElement } = useAppLayout();
  const { visit } = useJournal();
  return (
    <JournalColumns>
      {visit && scrollElement ? (
        <JournalDays scroller={scrollElement} visit={visit} />
      ) : (
        <JournalListSkeleton />
      )}
    </JournalColumns>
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
  const onEntryChange = useRecordEntry(loaded.around);
  if (loaded.visit !== visit.id)
    setLoaded({
      around: covers(feed.data, visit.start.date)
        ? loaded.around
        : startOf(visit),
      visit: visit.id,
    });

  if (feed.data)
    return (
      <DaysReadAtProvider key={loaded.around} readAt={feed.dataUpdatedAt}>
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
          onEntryChange={onEntryChange}
          scroller={scroller}
          visit={visit}
        />
      </DaysReadAtProvider>
    );
  if (feed.isPending) return <JournalListSkeleton />;
  return (
    <div className="journal-column flex min-h-full">
      <JournalLoadFailed
        part="The journal"
        loading={feed.isFetching}
        onRetry={() => void feed.refetch()}
      />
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
  onEntryChange,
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
  onEntryChange: (entry: JournalListEntry) => void;
  scroller: HTMLElement;
  visit: JournalVisit;
}) {
  const { arriving, movedByList, openDay, showMonth, showUpcoming, today } =
    useJournal();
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

  const [start, setStart] = useState((): ListStart | undefined => {
    const { date, offset } = visit.start;
    // Today opens at the very top of the list, below the later days.
    if (date === today && offset === undefined) return undefined;
    // A day without writing leaves the list, also when it was the last place.
    if (!rows.some((row) => row.key === date)) return undefined;
    return {
      key: date,
      offset: offset ?? -(mobile ? PHONE_DAY_OFFSET : DAY_OFFSET),
    };
  });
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
    <div data-journal-list>
      <LongList
        arriving={arriving}
        movedByList={movedByList}
        estimateHeight={(row) =>
          row.type === "gap" ? 50 : estimateHeight(row.entry)
        }
        header={
          <div ref={before}>
            <JournalListStart {...context} />
          </div>
        }
        loading={loading}
        rows={rows}
        scroller={scroller}
        start={start}
      >
        {(row) =>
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
                  : { block: visit.block, picked: visit.picked && !mobile }
              }
              entry={row.entry}
              onArrived={() => {
                arrived.current = true;
                // Hold the linked block in its place, not the top of its day.
                const day =
                  visit.block &&
                  scroller.querySelector(`[data-journal-day="${visit.day}"]`);
                if (day)
                  setStart({
                    key: visit.day,
                    offset: scrolledPast(scroller, day),
                  });
              }}
              onDraft={onDraft}
              onEntryChange={onEntryChange}
            />
          )
        }
      </LongList>
      <div ref={after}>
        <JournalListEnd {...context} />
      </div>
    </div>
  );
}

/** Roughly how tall a day will be: its heading, and its writing. */
function estimateHeight({ document }: JournalListEntry) {
  return (
    DAY_HEADING_HEIGHT + (document?.state.length ?? 0) / CHARACTERS_PER_PIXEL
  );
}

function JournalDay({
  entry,
  onEntryChange,
  ...editor
}: Pick<
  ComponentProps<typeof JournalEntryProvider>,
  "entry" | "onEntryChange"
> &
  Pick<
    ComponentProps<typeof JournalEntryEditor>,
    "arriving" | "onArrived" | "onDraft"
  >) {
  return (
    <JournalEntryProvider entry={entry} onEntryChange={onEntryChange}>
      <JournalEntryWrapper>
        <JournalEntryEditor {...editor}>
          <JournalEntryHeader data-editor-heading />
        </JournalEntryEditor>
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
        <JournalLoadFailed {...context} part="Newer entries" />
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
        <JournalLoadFailed {...context} part="Older entries" />
      ) : context.older ? (
        context.loading && <JournalEntrySkeleton className="journal-day" />
      ) : (
        context.hasEntries && <p>That’s your first entry.</p>
      )}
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
    // When a new day starts, the line above the list stays while this loads.
    placeholderData: keepPreviousData,
  });
  return enabled ? data.filter((date) => date > today) : [];
}

/** Keep the list and the calendar in step with a day that changed. */
function useRecordEntry(around: string | null) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // The change can arrive after the reader moved to another part of the journal.
  const current = useRef(around);
  current.current = around;
  return useCallback(
    (entry: JournalListEntry) => {
      queryClient.setQueryData(
        journalFeedOptions(trpc, current.current).queryKey,
        (feed) => feed && recordEntry(feed, entry),
      );
      void queryClient.invalidateQueries({
        queryKey: trpc.journal.getDates.queryKey(),
      });
    },
    [queryClient, trpc],
  );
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
