"use client";

import { usePathname } from "next/navigation";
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
import { useWorkspaceRouter, workspacePath } from "~/workspaces/navigation";
import { withinWorkspace, workspaceIdFromPath } from "~/workspaces/paths";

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
function journalDay(pathname: string, today: string) {
  const path = withinWorkspace(pathname);
  if (path === "/journal") return today;
  return z.iso.date().safeParse(/^\/journal\/([^/]+)$/.exec(path)?.[1]).data;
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
  const router = useWorkspaceRouter();
  const today = useToday();
  const [visit, setVisit] = useState<JournalVisit>();
  const [view, setView] = useState({ month: "", reading: "" });
  const [calendarBeside, setCalendarBeside] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const visits = useRef(0);
  const leaving = useRef<() => void>(undefined);
  const arriving = useRef(false);
  const latest = useRef({ calendarBeside, today, view, visit });
  latest.current = { calendarBeside, today, view, visit };

  const setReading = useCallback((reading: string) => {
    setView((current) =>
      current.reading === reading
        ? current
        : { month: reading.slice(0, 7), reading },
    );
  }, []);

  /** Open the place the current history entry stands for. */
  const arrive = useCallback(
    (options: { picked?: boolean; start?: Position | { date: string } }) => {
      const { today } = latest.current;
      const path = window.location.pathname;
      const day = today && journalDay(path, today);
      setCalendarOpen(false);
      if (!day) return setVisit(undefined);
      const start = options.start ?? savedPosition() ?? { date: day };
      visits.current++;
      setVisit({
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
      const { today, view, visit } = latest.current;
      const href = date === today ? "/journal" : `/journal/${date}`;
      if (!visit) return router.push(href);
      const path = workspacePath(href, workspaceIdFromPath(visit.path));
      leaving.current?.();
      // The list is already here, so this needs no page from the server.
      if (path !== visit.path || view.reading !== date)
        window.history.pushState(null, "", path);
      arrive({ picked: true, start: { date } });
    },
    [arrive, router],
  );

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
