"use client";

import { CalendarDays, ChevronUp } from "lucide-react";
import { addDays } from "~/lib/local-date";
import {
  dateRange,
  dayOf,
  monthName,
  shortDate,
  weekday,
} from "./journal-dates";
import type { JournalRow } from "./journal-rows";

/** A longer gap opens in the calendar instead. */
export const MAX_GAP_BUTTONS = 14;

/** One line for the days without writing between two days. */
export function JournalGap({
  gap: { days, from, to },
  today,
  open,
  onToggle,
  onPick,
}: {
  gap: Extract<JournalRow, { type: "gap" }>;
  today: string;
  open: boolean;
  onToggle: () => void;
  onPick: (date: string) => void;
}) {
  return (
    <div className="journal-column journal-gap">
      <button
        type="button"
        aria-expanded={days > MAX_GAP_BUTTONS ? undefined : open}
        onClick={onToggle}
      >
        <span>
          <b>{dateRange(from, to, today)}</b>{" "}
          {days === 1 ? "nothing written" : `${days} days without writing`}
        </span>
      </button>
      {open && (
        <ul>
          {Array.from({ length: days }, (_, index) => {
            const date = addDays(to, -index);
            const day = `${dayOf(date).getDate()} ${weekday(date).slice(0, 3)}`;
            return (
              <li key={date}>
                <button
                  type="button"
                  aria-label={`${day}, ${monthName(date)}`}
                  onClick={() => onPick(date)}
                >
                  {day}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Keeps entries for later days out of the way, so the journal opens on today. */
export function JournalUpcoming({
  dates,
  today,
  onOpen,
}: {
  dates: readonly string[];
  today: string;
  onOpen: () => void;
}) {
  return (
    <button type="button" className="journal-upcoming" onClick={onOpen}>
      <CalendarDays aria-hidden="true" />
      <span>
        <b>Upcoming</b>{" "}
        {dates.map((date) => shortDate(date, today)).join(" · ")}
      </span>
      <ChevronUp aria-hidden="true" />
    </button>
  );
}
