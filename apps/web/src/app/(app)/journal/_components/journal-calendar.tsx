"use client";

import { Calendar } from "@acme/ui/calendar";
import { cn } from "@acme/ui/utils";
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { addDays, localDate } from "~/lib/local-date";
import { useTRPC } from "~/trpc/react";
import { dayOf, longDate, weekday } from "./journal-dates";
import { useJournal, useJournalReading } from "./journal-provider";

/** How far the year menu reaches from today. */
const YEARS_BACK = 50;
const YEARS_AHEAD = 10;

/** The month being read, with a mark on each day that has writing. */
export function JournalCalendar({
  onPick,
  ...props
}: Omit<
  ComponentProps<typeof JournalMonth>,
  "month" | "onMonthChange" | "onPick" | "reading" | "today" | "written"
> & { onPick?: () => void }) {
  const trpc = useTRPC();
  const { openDay, today } = useJournal();
  const { month, reading = today, setMonth } = useJournalReading();
  const from = `${month}-01`;
  const { data: written = [] } = useQuery({
    ...trpc.journal.getDates.queryOptions({
      from,
      to: addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1),
    }),
  });
  return (
    <JournalMonth
      {...props}
      month={month}
      onMonthChange={setMonth}
      onPick={(date) => {
        onPick?.();
        openDay(date);
      }}
      reading={reading}
      today={today}
      written={written}
    />
  );
}

export function JournalMonth({
  className,
  month,
  onMonthChange,
  onPick,
  reading,
  today,
  written,
  autoFocus,
}: {
  className?: string;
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
            longDate(date),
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
  );
}
