"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { useAssistantPanelOpen } from "~/app/(app)/@chatSidebar/_components/chat-sidebar-provider";
import { JournalCalendar } from "./journal-calendar";
import { JournalMonthSkeleton } from "./journal-month-skeleton";
import { useJournal, useJournalReading } from "./journal-provider";

/**
 * The days, and the calendar beside them.
 *
 * `journal.css` decides whether the calendar fits, so the days have their place
 * from the first drawing on. The header asks this component, because it shows
 * the calendar when there is no room for it here.
 */
export function JournalColumns({ children }: { children: ReactNode }) {
  const assistantOpen = useAssistantPanelOpen();
  const { setCalendarBeside, visit } = useJournal();
  const { calendarBeside } = useJournalReading();
  const room = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = room.current;
    if (!element) return;
    const update = () => setCalendarBeside(element.clientWidth > 0);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [setCalendarBeside]);

  return (
    <div className="journal-layout" data-assistant-open={assistantOpen}>
      {children}
      <div className="journal-calendar-room" ref={room}>
        <aside aria-label="Calendar">
          {visit && calendarBeside ? (
            <JournalCalendar />
          ) : (
            <JournalMonthSkeleton />
          )}
        </aside>
      </div>
    </div>
  );
}
