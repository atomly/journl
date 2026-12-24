"use client";

import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { addDays } from "~/lib/local-date";
import { useTRPC } from "~/trpc/react";
import { JournalMonth } from "./journal-month";
import { useJournal, useJournalReading } from "./journal-provider";

/** The month being read, with a mark on each day that has writing. */
export function JournalCalendar({
  onPick,
  ...props
}: Omit<
  ComponentProps<typeof JournalMonth>,
  | "loading"
  | "month"
  | "onMonthChange"
  | "onPick"
  | "reading"
  | "today"
  | "written"
> & { onPick?: () => void }) {
  const trpc = useTRPC();
  const { openDay, today } = useJournal();
  const { month, reading = today, setMonth } = useJournalReading();
  const from = `${month}-01`;
  const { data: written = [], isPending } = useQuery({
    ...trpc.journal.getDates.queryOptions({
      from,
      to: addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1),
    }),
  });
  return (
    <JournalMonth
      {...props}
      loading={isPending}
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
