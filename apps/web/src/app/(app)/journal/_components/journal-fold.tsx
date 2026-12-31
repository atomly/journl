"use client";

import { Button } from "@acme/ui/button";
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
const MAX_GAP_BUTTONS = 14;

/** One line for the days without writing between two days. */
export function JournalGap({
  gap: { days, from, to },
  today,
  open,
  onToggle,
  onPick,
  onShowMonth,
}: {
  gap: Extract<JournalRow, { type: "gap" }>;
  today: string;
  open: boolean;
  onToggle: () => void;
  onPick: (date: string) => void;
  onShowMonth: (month: string) => void;
}) {
  const long = days > MAX_GAP_BUTTONS;
  return (
    <div className="journal-column journal-gap">
      <Button
        variant="link"
        size="sm"
        className="h-9 w-full justify-start gap-3 px-0 font-normal text-muted-foreground after:h-px after:flex-1 after:bg-border hover:text-foreground hover:no-underline"
        aria-expanded={long ? undefined : open}
        // It opens where the gap ends, to look back from there.
        onClick={() => (long ? onShowMonth(to.slice(0, 7)) : onToggle())}
      >
        <span>
          <b className="font-medium">{dateRange(from, to, today)}</b>{" "}
          {days === 1 ? "nothing written" : `${days} days without writing`}
        </span>
      </Button>
      {open && (
        <ul>
          {Array.from({ length: days }, (_, index) => {
            const date = addDays(to, -index);
            const day = `${dayOf(date).getDate()} ${weekday(date).slice(0, 3)}`;
            return (
              <li key={date}>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 border-border font-normal"
                  aria-label={`${day}, ${monthName(date)}`}
                  onClick={() => onPick(date)}
                >
                  {day}
                </Button>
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
    <Button
      variant="ghost"
      size="sm"
      className="journal-upcoming h-10 justify-start gap-2.5 border-border px-3 font-normal text-muted-foreground"
      onClick={onOpen}
    >
      <CalendarDays aria-hidden="true" className="size-4" />
      <span>
        <b className="font-medium text-foreground">Upcoming</b>{" "}
        {dates.map((date) => shortDate(date, today)).join(" · ")}
      </span>
      <ChevronUp aria-hidden="true" className="ml-auto size-4" />
    </Button>
  );
}
