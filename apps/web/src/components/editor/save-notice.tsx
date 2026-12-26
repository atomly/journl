"use client";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@acme/ui/alert-dialog";
import { Button, buttonVariants } from "@acme/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@acme/ui/popover";
import { cn } from "@acme/ui/utils";
import {
  CloudOffIcon,
  type LucideIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { usePausedTyping } from "~/documents/client";
import { formatDate } from "~/lib/format-date";
import type { SaveProblem } from "./use-save-state";

type Description = {
  icon: LucideIcon;
  /** Names the icon. */
  label: string;
  title: string;
  description?: string;
};

export function describeProblem({
  href,
  kind,
  unsaved,
}: SaveProblem): Description {
  switch (kind) {
    case "offline":
      return {
        description: unsaved
          ? "Your edits will be saved once the connection is back."
          : "You can keep writing. Your edits will be saved once the connection is back.",
        icon: CloudOffIcon,
        label: "Offline",
        title: "Offline",
      };
    case "outdated":
      return {
        description: "This tab is running an older version of Journl.",
        icon: RefreshCwIcon,
        label: "Reload",
        title: "Reload to update the editor.",
      };
    case "title not saved":
      return {
        description: "Check your connection and try again.",
        icon: TriangleAlertIcon,
        label: "Title not saved",
        title: "The title was not saved.",
      };
    case "stopped":
      return {
        description:
          "Copy any unsaved text before reopening this document. If it still won’t open, contact support.",
        icon: TriangleAlertIcon,
        label: "Editor unavailable",
        title: "This document can’t be edited safely.",
      };
    case "unreadable":
      return {
        description: `The writing of ${dayAt(href)} can’t be shown. It has not been changed. ${
          unsaved
            ? "Your other entries are being saved."
            : "Your other entries are saved."
        }`,
        icon: TriangleAlertIcon,
        label: "Entry not opened",
        title: "A journal entry could not be opened.",
      };
    case "missing":
      return {
        description: "This document is no longer available.",
        icon: TriangleAlertIcon,
        label: "Editing paused",
        title: "Editing paused",
      };
    case "refused":
      return {
        description:
          "These edits could not be saved. You can copy them from the editor before you discard them.",
        icon: TriangleAlertIcon,
        label: "Editing paused",
        title: "Editing paused",
      };
  }
}

/** The day of a journal entry, from its address. */
function dayAt(href = "") {
  const date = new Date(`${href.split("/").at(-1)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? "this entry" : formatDate(date);
}

const PAUSES_EDITING: ReadonlySet<SaveProblem["kind"]> = new Set([
  "missing",
  "refused",
  "stopped",
]);

type SaveNoticeProps = {
  problem: SaveProblem;
  /** Where the unsaved changes are, if that is not the current page. */
  documentHref?: string;
  /** The user closed the dialog about this problem without resolving it. */
  minimized?: boolean;
  /** The user closed the dialog without deciding, or opened it again. */
  onMinimize(minimized: boolean): void;
  onReload(): void;
};

/**
 * An icon for a problem with saving. Press it to see what happened and what to
 * do about it.
 *
 * Open the dialog automatically when editing has stopped or cannot start.
 */
export function SaveNotice(props: SaveNoticeProps) {
  return PAUSES_EDITING.has(props.problem.kind) ? (
    <EditingPaused {...props} />
  ) : (
    <ProblemDetails key={props.problem.kind} {...props} />
  );
}

function ProblemDetails({ problem, documentHref, onReload }: SaveNoticeProps) {
  const { title, description } = describeProblem(problem);
  const { kind, tryAgain } = problem;
  const icon = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const explained = useRef(false);
  const showDetails = (next: boolean) => {
    if (next) explained.current = true;
    setOpen(next);
  };
  usePausedTyping(() => {
    if (kind !== "outdated") return;
    if (explained.current) flash(icon.current);
    else showDetails(true);
  });
  return (
    <Popover open={open} onOpenChange={showDetails}>
      <span ref={icon} className="inline-flex rounded-full">
        <PopoverTrigger render={<ProblemIcon problem={problem} />} />
      </span>
      {/* Without a press on the icon it opened in the middle of a sentence.
          The next space would press the button if that took the focus. */}
      <PopoverContent
        initialFocus={(pressedWith) => pressedWith !== ""}
        align="end"
        sideOffset={8}
        className="gap-3 p-4"
      >
        <PopoverHeader className="gap-1">
          <PopoverTitle>{title}</PopoverTitle>
          <PopoverDescription>{description}</PopoverDescription>
        </PopoverHeader>
        <div className="flex flex-wrap gap-2 empty:hidden">
          {kind === "outdated" && (
            <Button className="pointer-coarse:min-h-11" onClick={onReload}>
              Reload
            </Button>
          )}
          {tryAgain && (
            <Button className="pointer-coarse:min-h-11" onClick={tryAgain}>
              Try again
            </Button>
          )}
          {documentHref && <OpenDocument href={documentHref} />}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Edits from several people merge on their own. This is for the exceptions,
 * such as a document that was deleted meanwhile. After closing the dialog, the user can still
 * read and copy the unsaved edits, and open it again from the icon.
 */
function EditingPaused({
  problem,
  documentHref,
  minimized = false,
  onMinimize,
}: SaveNoticeProps) {
  const dialog = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLSpanElement>(null);
  usePausedTyping(() => flash(icon.current));
  const { discard, unsaved } = problem;
  const canDiscard = unsaved && discard !== undefined;
  const { title, description } = describeProblem(problem);
  return (
    <>
      <span ref={icon} className="inline-flex rounded-full">
        <ProblemIcon problem={problem} onClick={() => onMinimize(false)} />
      </span>
      <AlertDialog open={!minimized} onOpenChange={(open) => onMinimize(!open)}>
        {/* It can open in the middle of a sentence. Focus the dialog instead of
            a button, or the next space would press that button. */}
        <AlertDialogContent
          ref={dialog}
          initialFocus={dialog}
          className="data-[size=default]:sm:max-w-lg"
        >
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive dark:bg-destructive/20">
              <TriangleAlertIcon />
            </AlertDialogMedia>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            {description && (
              <AlertDialogDescription>{description}</AlertDialogDescription>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {canDiscard ? "Review my edits first" : "Close"}
            </AlertDialogCancel>
            {documentHref && (
              <OpenDocument
                href={documentHref}
                onClick={() => onMinimize(true)}
              />
            )}
            {canDiscard && (
              <Button variant="destructive" onClick={() => void discard()}>
                Discard unsaved edits and reopen
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Leads to the unsaved changes when they are on another page. */
function OpenDocument(props: { href: string; onClick?(): void }) {
  return (
    <Link
      {...props}
      className={cn(
        buttonVariants({ variant: "outline" }),
        "pointer-coarse:min-h-11",
      )}
    >
      Open document
    </Link>
  );
}

type ProblemIconProps = React.ComponentProps<typeof Button> & {
  problem: SaveProblem;
};

function ProblemIcon({ problem, ...props }: ProblemIconProps) {
  const { icon: Icon, label } = describeProblem(problem);
  const needsUser = problem.kind !== "offline" && problem.kind !== "outdated";
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={label}
      title={label}
      {...props}
      className={cn(
        "pointer-coarse:size-11 size-8 rounded-full",
        needsUser
          ? "text-destructive hover:text-destructive aria-expanded:text-destructive"
          : "text-warning hover:text-warning aria-expanded:text-warning",
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
    </Button>
  );
}

const FLASH_MS = 500;

function flash(element: HTMLElement | null) {
  element?.animate(
    [
      { outline: "2px solid var(--ring)", outlineOffset: "1px" },
      { outline: "2px solid transparent", outlineOffset: "1px" },
    ],
    { duration: FLASH_MS, iterations: 2 },
  );
}
