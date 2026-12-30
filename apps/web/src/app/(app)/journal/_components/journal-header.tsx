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
import { cn } from "@acme/ui/utils";
import { ArrowDown, ArrowUp, CalendarDays, ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { CrumbSkeleton } from "~/app/(app)/@header/_components/header-crumbs";
import { useAppPreferences } from "~/components/preferences/app-preferences-provider";
import { CrumbSeparator } from "~/components/ui/crumb-separator";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { journalTitle } from "~/lib/journal-date";
import { JournalCalendar } from "./journal-calendar";
import { shortDate } from "./journal-dates";
import { journalDay, useJournal, useJournalReading } from "./journal-provider";

/** The day in the address. The server knows it, unlike today's date. */
const useLinkedDay = () => journalDay(usePathname(), "");

/** The day being read. On phones it opens the calendar. */
export function JournalCrumbs() {
  const mobile = useIsMobile();
  const { today } = useJournal();
  const { reading, calendarOpen, setCalendarOpen } = useJournalReading();
  const linked = useLinkedDay();
  if (!reading || !mobile) {
    const day = reading ?? linked;
    return (
      <>
        <span className="shrink-0 text-muted-foreground max-[701px]:hidden">
          Journal
        </span>
        <CrumbSeparator className="max-[701px]:hidden" />
        {day ? (
          <span className="min-w-0 truncate font-medium max-[701px]:hidden">
            {journalTitle(day)}
          </span>
        ) : (
          <CrumbSkeleton className="max-[701px]:hidden" />
        )}
        {!reading && (
          // On phones, in the place of the button below.
          <span
            className="px-2 min-[701px]:hidden"
            data-journal-date={
              !linked || linked.startsWith(`${new Date().getFullYear()}`)
                ? "short"
                : "long"
            }
          >
            <CrumbSkeleton className="max-[701px]:w-16" />
          </span>
        )}
      </>
    );
  }
  return (
    // Its own provider, or this would open the Ask Journl drawer as well.
    <DrawerProvider>
      <Drawer open={calendarOpen} onOpenChange={setCalendarOpen}>
        <DrawerTrigger asChild>
          <Button
            variant="ghost"
            className="h-11 shrink-0 gap-1.5 rounded-lg px-2 font-semibold text-[15px]"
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
  const { preferences } = useAppPreferences();
  const linked = useLinkedDay();
  const atToday = reading ? reading === today : !linked;
  const Arrow = reading && reading < today ? ArrowUp : ArrowDown;
  return (
    <>
      {!(mobile && atToday) && (
        <Button
          variant="ghost"
          data-journal-today={atToday ? "here" : "away"}
          className={cn(
            atToday && "max-[701px]:hidden",
            !reading && "disabled:opacity-100",
          )}
          disabled={atToday || !reading}
          onClick={() => openDay(today)}
        >
          {!atToday && (
            <Arrow aria-hidden="true" className={cn(!reading && "invisible")} />
          )}
          Today
        </Button>
      )}
      {!reading && (
        // The room for the button below. The header is 2 pixels wider than the
        // journal, which has the calendar beside it from 800 pixels on.
        <Button
          variant="ghost"
          size="icon"
          aria-label="Calendar"
          className={cn(
            "text-muted-foreground disabled:opacity-100 max-[701px]:hidden",
            !preferences.chatSidebarOpen && "@min-[802px]/app-header:hidden",
          )}
          disabled
        >
          <CalendarDays />
        </Button>
      )}
      {reading && !mobile && !calendarBeside && (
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
            className="p-3"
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
