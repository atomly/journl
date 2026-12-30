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
  const calendar = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    // Without room, it has no width. The column around it is as high as the list,
    // which changes its height all the time.
    const element = calendar.current;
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
      <div className="journal-calendar-room">
        <aside aria-label="Calendar" ref={calendar}>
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
