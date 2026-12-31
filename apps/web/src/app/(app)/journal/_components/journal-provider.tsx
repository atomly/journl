"use client";

import { blockInAddress } from "@acme/better-editor/engine/block-address";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { z } from "zod/v4";
import { useToday } from "~/hooks/use-today";
import { useSamePageLinks } from "~/lib/same-page-links";
import { useWorkspaceId } from "~/workspaces/workspace-scope";

/** One arrival at a place in the journal. Each opens the list afresh. */
export type JournalVisit = {
  id: number;
  path: string;
  /** The day the address stands for. It shows even while it is empty. */
  day: string;
  /** Today's date on arrival. It stays in the list after midnight. */
  today: string;
  /** Where to start reading: a day, and how far it is scrolled past the top. */
  start: { date: string; offset?: number };
  /** Someone picked the day here, so an empty one is ready for typing. */
  picked: boolean;
  /** The block of that day that a link leads to. */
  block?: string;
};

const zPosition = z.object({ date: z.iso.date(), offset: z.number() });
type Position = z.infer<typeof zPosition>;

/** The history entry remembers the place, so it survives a reload. */
function savedPosition() {
  const state = z
    .object({ journalPosition: zPosition })
    .safeParse(window.history.state);
  return state.data?.journalPosition;
}

/** Remember a place for when the reader comes back to this history entry. */
export function savePosition(position: Position) {
  window.history.replaceState(
    { ...window.history.state, journalPosition: position },
    "",
  );
}

/** The date of a journal address, `today` for the journal itself. */
export function journalDay(pathname: string, today: string) {
  const [, , , view, date, ...rest] = pathname.split("/");
  if (view !== "journal" || rest.length) return;
  return date ? z.iso.date().safeParse(date).data : today;
}

type Journal = {
  today: string;
  /** Undefined outside the journal, and until the browser knows the date. */
  visit: JournalVisit | undefined;
  /** Go to a day. Back returns to the current place. */
  openDay(date: string): void;
  /** Show the entries after today, starting from one. */
  showUpcoming(date: string): void;
  setReading(date: string): void;
  /** The list saves its place through this before the reader leaves it. */
  leaving: React.RefObject<(() => void) | undefined>;
  /** The page scrolls by itself to the day someone came for. */
  arriving: React.RefObject<boolean>;
  /**
   * How far the list moved the page by itself: to the day someone opened, or to
   * hold what is being read when a new day starts above it. The header takes it
   * out of its count.
   */
  movedByList: React.RefObject<number>;
  setCalendarBeside(beside: boolean): void;
  /** Bring the calendar to a month, and open it if it is in the header. */
  showMonth(month: string): void;
};

type JournalReading = {
  /** The day being read. The header and the calendar follow it. */
  reading: string | undefined;
  /** The month the calendar shows, such as `2026-12`. */
  month: string;
  setMonth(month: string): void;
  calendarBeside: boolean;
  calendarOpen: boolean;
  setCalendarOpen(open: boolean): void;
};

const JournalContext = createContext<Journal | undefined>(undefined);
const JournalReadingContext = createContext<JournalReading | undefined>(
  undefined,
);

/** What the journal, its calendar and the header share. */
export function JournalProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const workspaceId = useWorkspaceId();
  const today = useToday();
  const [visit, setVisit] = useState<JournalVisit>();
  const [view, setView] = useState({ month: "", reading: "" });
  const [calendarBeside, setCalendarBeside] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const visits = useRef(0);
  const leaving = useRef<() => void>(undefined);
  const arriving = useRef(false);
  const movedByList = useRef(0);
  const latest = useRef({ calendarBeside, today, view, visit, workspaceId });
  latest.current = { calendarBeside, today, view, visit, workspaceId };

  const setReading = useCallback((reading: string) => {
    setView((current) =>
      current.reading === reading
        ? current
        : { month: reading.slice(0, 7), reading },
    );
  }, []);

  /**
   * Open the place the current history entry stands for.
   *
   * It reads the address from `window`, not from `usePathname`. The place is
   * saved in the history entry, so both have to come from the same one. Next.js
   * updates `usePathname` a little later, and not at all when going back to
   * another place on the same day.
   */
  const arrive = useCallback(
    (options: {
      block?: string;
      picked?: boolean;
      start?: Position | { date: string };
    }) => {
      const { today } = latest.current;
      const path = window.location.pathname;
      const day = today && journalDay(path, today);
      setCalendarOpen(false);
      if (!day) return setVisit(undefined);
      const start = options.start ?? savedPosition() ?? { date: day };
      visits.current++;
      setVisit({
        block:
          options.block ??
          (options.start ? undefined : blockInAddress(window.location.href)),
        day,
        id: visits.current,
        path,
        picked: options.picked ?? false,
        start,
        today,
      });
      setView({ month: start.date.slice(0, 7), reading: start.date });
    },
    [],
  );

  const known = Boolean(today);
  useLayoutEffect(() => {
    // Moves within the journal have already arrived.
    if (known && latest.current.visit?.path !== pathname) arrive({});
  }, [arrive, known, pathname]);

  useEffect(() => {
    const onPopState = () => {
      const { today } = latest.current;
      if (journalDay(window.location.pathname, today)) arrive({});
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [arrive]);

  const openDay = useCallback(
    (date: string) => {
      const { today, view, visit, workspaceId } = latest.current;
      const journal = `/w/${workspaceId}/journal`;
      const path = date === today ? journal : `${journal}/${date}`;
      if (!visit) return router.push(path);
      leaving.current?.();
      // The list is already here, so this needs no page from the server. Next.js
      // follows `pushState`, but `router.push` would ask the server.
      if (path !== visit.path || view.reading !== date)
        window.history.pushState(null, "", path);
      arrive({ picked: true, start: { date } });
    },
    [arrive, router],
  );

  useSamePageLinks((address) => {
    const { visit } = latest.current;
    const block = blockInAddress(address);
    if (!visit || !block) return;
    leaving.current?.();
    arrive({ block, start: { date: visit.day } });
  });

  const showUpcoming = useCallback(
    (date: string) => arrive({ start: { date } }),
    [arrive],
  );

  const showMonth = useCallback((month: string) => {
    setView((current) => ({ ...current, month }));
    if (!latest.current.calendarBeside) setCalendarOpen(true);
  }, []);

  const journal = useMemo<Journal>(
    () => ({
      arriving,
      leaving,
      movedByList,
      openDay,
      setCalendarBeside,
      setReading,
      showMonth,
      showUpcoming,
      today,
      visit,
    }),
    [openDay, setReading, showMonth, showUpcoming, today, visit],
  );
  const reading = useMemo<JournalReading>(
    () => ({
      calendarBeside,
      calendarOpen,
      month: view.month,
      reading: visit && view.reading,
      setCalendarOpen(open) {
        // The calendar opens on the day being read, wherever it was left.
        if (open)
          setView(({ reading }) => ({ month: reading.slice(0, 7), reading }));
        setCalendarOpen(open);
      },
      setMonth: (month) => setView((current) => ({ ...current, month })),
    }),
    [calendarBeside, calendarOpen, view, visit],
  );

  return (
    <JournalContext value={journal}>
      <JournalReadingContext value={reading}>{children}</JournalReadingContext>
    </JournalContext>
  );
}

export function useJournal() {
  const journal = useContext(JournalContext);
  if (!journal) throw new Error("useJournal must be used in JournalProvider");
  return journal;
}

export function useJournalReading() {
  const reading = useContext(JournalReadingContext);
  if (!reading)
    throw new Error("useJournalReading must be used in JournalProvider");
  return reading;
}
