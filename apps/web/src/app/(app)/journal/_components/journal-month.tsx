"use client";

import { Calendar } from "@acme/ui/calendar";
import { cn } from "@acme/ui/utils";
import { journalTitle } from "~/lib/journal-date";
import { localDate } from "~/lib/local-date";
import { dayOf, weekday } from "./journal-dates";

/** How far the year menu reaches from today. */
const YEARS_BACK = 50;
const YEARS_AHEAD = 10;

/** One month to pick a day from. */
export function JournalMonth({
  className,
  loading,
  month,
  onMonthChange,
  onPick,
  reading,
  today,
  written,
  autoFocus,
}: {
  className?: string;
  /** Its days with writing are not known yet. */
  loading?: boolean;
  /** Such as `2026-12`. */
  month: string;
  onMonthChange: (month: string) => void;
  onPick: (date: string) => void;
  /** The highlighted day. */
  reading: string;
  today: string;
  /** Days with writing. */
  written: readonly string[];
  /** Start on the highlighted day, for a calendar that opens on request. */
  autoFocus?: boolean;
}) {
  const year = Number(today.slice(0, 4));
  return (
    <div aria-busy={loading}>
      <Calendar
        autoFocus={autoFocus}
        captionLayout="dropdown"
        className={cn("journal-calendar", className)}
        endMonth={new Date(year + YEARS_AHEAD, 11)}
        formatters={{
          formatMonthDropdown: (date) =>
            date.toLocaleDateString("en-US", { month: "long" }),
        }}
        labels={{
          labelDayButton: (day) => {
            const date = localDate(day);
            return [
              weekday(date),
              journalTitle(date),
              written.includes(date) && "has writing",
              date === today && "today",
            ]
              .filter(Boolean)
              .join(", ");
          },
        }}
        mode="single"
        modifiers={{ written: written.map(dayOf) }}
        modifiersClassNames={{ written: "journal-calendar-written" }}
        month={dayOf(`${month}-01`)}
        onDayClick={(day) => onPick(localDate(day))}
        onMonthChange={(day) => onMonthChange(localDate(day).slice(0, 7))}
        selected={dayOf(reading)}
        showOutsideDays={false}
        startMonth={new Date(year - YEARS_BACK, 0)}
        today={dayOf(today)}
      />
    </div>
  );
}
