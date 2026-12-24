"use client";

import { Button } from "@acme/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerProvider,
  DrawerTitle,
  DrawerTrigger,
} from "@acme/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@acme/ui/popover";
import { ArrowDown, ArrowUp, CalendarDays, ChevronDown } from "lucide-react";
import { useEffect, useRef } from "react";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { journalTitle } from "~/lib/journal-date";
import { JournalCalendar } from "./journal-calendar";
import { shortDate } from "./journal-dates";
import { useJournal, useJournalReading } from "./journal-provider";

/** The day being read. On phones it opens the calendar. */
export function JournalCrumbs() {
  const mobile = useIsMobile();
  const { today } = useJournal();
  const { reading, calendarOpen, setCalendarOpen } = useJournalReading();
  if (!reading)
    return <span className="min-w-0 truncate font-medium">Journal</span>;
  if (!mobile)
    return (
      <>
        <span className="shrink-0 text-muted-foreground">Journal</span>
        <span aria-hidden className="journl-crumb-separator">
          /
        </span>
        <span className="min-w-0 truncate font-medium">
          {journalTitle(reading)}
        </span>
      </>
    );
  return (
    // Its own provider, or this would open the Ask Journl drawer as well.
    <DrawerProvider>
      <Drawer open={calendarOpen} onOpenChange={setCalendarOpen}>
        <DrawerTrigger asChild>
          <Button
            variant="ghost"
            className="journl-crumb-current h-11 shrink-0 gap-1.5 rounded-lg px-2 font-semibold text-[15px]"
            aria-label={`${journalTitle(reading)}, open calendar`}
            data-journal-date={
              reading.slice(0, 4) === today.slice(0, 4) ? "short" : "long"
            }
          >
            {shortDate(reading, today)}
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </Button>
        </DrawerTrigger>
        <DrawerContent aria-describedby={undefined} className="journal-sheet">
          <DrawerTitle className="sr-only">Choose a day</DrawerTitle>
          <JournalCalendar />
        </DrawerContent>
      </Drawer>
    </DrawerProvider>
  );
}

/** The way back to today, and the calendar when it is not beside the page. */
export function JournalHeaderActions() {
  const mobile = useIsMobile();
  const picked = useRef(false);
  const { openDay, today } = useJournal();
  const { calendarBeside, calendarOpen, reading, setCalendarOpen } =
    useJournalReading();
  useEffect(() => {
    if (calendarOpen) picked.current = false;
  }, [calendarOpen]);
  if (!reading) return null;
  const atToday = reading === today;
  const Arrow = reading < today ? ArrowUp : ArrowDown;
  return (
    <>
      {!(mobile && atToday) && (
        <Button
          variant="ghost"
          data-journal-today={atToday ? "here" : "away"}
          disabled={atToday}
          onClick={() => openDay(today)}
        >
          {!atToday && <Arrow aria-hidden="true" />}
          Today
        </Button>
      )}
      {!mobile && !calendarBeside && (
        <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground aria-expanded:text-foreground"
              />
            }
            aria-label="Calendar"
          >
            <CalendarDays />
          </PopoverTrigger>
          <PopoverContent
            align="end"
            aria-label="Choose a day"
            className="journal-popover"
            // A picked day takes the focus itself.
            finalFocus={() => !picked.current}
          >
            <JournalCalendar
              autoFocus
              onPick={() => {
                picked.current = true;
              }}
            />
          </PopoverContent>
        </Popover>
      )}
    </>
  );
}
