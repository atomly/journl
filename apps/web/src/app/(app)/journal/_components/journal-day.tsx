"use client";

import { focusEmptyEditor } from "@acme/better-editor/ui/focus-empty-editor";
import { cn } from "@acme/ui/utils";
import type { Editor } from "@tiptap/core";
import Link from "next/link";
import type { ComponentProps, RefObject } from "react";
import { journalTitle } from "~/lib/journal-date";
import { weekday } from "./journal-dates";

/** One day of the journal. A press on its blank space starts writing. */
export function JournalDay({
  className,
  date,
  editor,
  ...props
}: ComponentProps<"section"> & {
  date: string;
  editor: RefObject<Editor | undefined>;
}) {
  return (
    <section
      aria-label={journalTitle(date)}
      data-journal-day={date}
      data-journal-entry
      data-reading-surface
      onPointerDown={(event) =>
        focusEmptyEditor(event, editor.current, "[data-journal-backlinks]")
      }
      className={cn("journal-column journal-day", className)}
      {...props}
    />
  );
}

/** The date above a day's writing, which leads to that day. */
export function JournalDayHeading({
  children,
  className,
  date,
  href,
  onOpen,
  today,
  ...props
}: ComponentProps<"div"> & {
  /** The menu beside the date. */
  children?: React.ReactNode;
  date: string;
  href: string;
  onOpen: () => void;
  today: string;
}) {
  return (
    <div className={cn("journal-day-heading", className)} {...props}>
      <div className="min-w-0 flex-1">
        <p>
          {weekday(date)}
          {date === today && " · Today"}
          {date > today && " · Upcoming"}
        </p>
        <h2 className="journl-editor-title">
          <Link
            href={href}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              onOpen();
            }}
          >
            {journalTitle(date)}
          </Link>
        </h2>
      </div>
      {/* It has its room before there is an entry, so the date stays in place. */}
      <div
        className="-my-1 pointer-coarse:size-11 size-10 shrink-0"
        data-journal-day-actions
      >
        {children}
      </div>
    </div>
  );
}
