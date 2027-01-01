"use client";

import { Alert, AlertDescription, AlertTitle } from "@acme/ui/alert";
import { Button } from "@acme/ui/button";
import { CommandGroup, CommandItem, CommandList } from "@acme/ui/command";
import { Skeleton } from "@acme/ui/skeleton";
import { cn } from "@acme/ui/utils";
import Link from "next/link";
import { pageName } from "~/lib/page-and-folder-names";
import type { RouterOutputs } from "~/trpc";
import { WorkspaceIcon } from "~/workspaces/workspace-icon";

/** A search starts with more letters than this. */
export const MIN_QUERY_LENGTH = 2;

/** What a search found, or why there is nothing. It belongs in a `Command`. */
export function SearchResults({
  error = false,
  loading = false,
  onOpen,
  onRetry,
  query,
  results,
  workspaces,
}: {
  error?: boolean;
  loading?: boolean;
  onOpen: (href: string) => void;
  onRetry: () => void;
  query: string;
  results?: RouterOutputs["notes"]["getSimilarNotes"];
  /** Each result names its workspace, for a search in all of them. */
  workspaces?: readonly { icon: string; id: string; name: string }[];
}) {
  const searching = query.length > MIN_QUERY_LENGTH;
  const notes = (searching && results?.notes) || [];
  return (
    <>
      {results?.aiUsageLimitReached && !error && (
        <div className="shrink-0 px-4 pt-4 sm:px-6">
          <Alert role="status" className="gap-1 p-3">
            <AlertTitle>AI usage limit reached</AlertTitle>
            <AlertDescription>Text search is still available.</AlertDescription>
          </Alert>
        </div>
      )}
      {/* The search field names this list, so it is here without results too. */}
      <CommandList
        className={cn(
          "max-h-80 min-h-0 overscroll-contain",
          notes.length && "px-4 py-4 sm:px-6",
        )}
        label="Results"
      >
        {notes.length > 0 && (
          <CommandGroup className="p-0">
            {notes.map((note) => {
              const home = workspaces?.find(
                ({ id }) => id === note.workspaceId,
              );
              const href =
                note.type === "journal"
                  ? `/w/${note.workspaceId}/journal/${note.date}`
                  : `/w/${note.workspaceId}/pages/${note.id}`;
              return (
                <CommandItem
                  asChild
                  className="grid cursor-pointer grid-cols-1 gap-0 in-data-[slot=dialog-content]:rounded-none!"
                  key={note.id}
                  onSelect={() => onOpen(href)}
                >
                  <Link
                    href={href}
                    // The item opens it already, also with Enter.
                    onNavigate={(event) => event.preventDefault()}
                  >
                    <div className="grid min-w-0 gap-1">
                      <div className="font-normal text-base leading-6">
                        {note.type === "page" ? (
                          <HighlightedText query={query}>
                            {pageName(note.header)}
                          </HighlightedText>
                        ) : (
                          new Date(`${note.date}T00:00`).toLocaleDateString()
                        )}
                        {" · "}
                        {note.type === "journal" ? "Journal" : "Page"}
                        {home && (
                          <span className="text-muted-foreground">
                            {" · "}
                            <WorkspaceIcon
                              icon={home.icon}
                              className="mr-1 inline size-3.5 align-[-2px]"
                            />
                            {home.name}
                          </span>
                        )}
                      </div>
                      <div className="flex min-w-0 items-start justify-between gap-3 text-muted-foreground">
                        <div className="line-clamp-2 min-w-0 flex-1 text-2sm leading-[1.6]">
                          <HighlightedText query={query} maxLength={120}>
                            {note.content}
                          </HighlightedText>
                        </div>
                        {note.type === "page" && (
                          <time
                            dateTime={note.updated_at}
                            className="shrink-0 whitespace-nowrap text-2xs leading-[1.9]"
                          >
                            Last updated{" "}
                            {new Date(note.updated_at).toLocaleDateString()}
                          </time>
                        )}
                      </div>
                    </div>
                  </Link>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
      </CommandList>
      {query.length > 0 && !searching && (
        <p
          role="status"
          className="px-4 pb-4 text-muted-foreground text-sm sm:px-6"
        >
          Enter at least {MIN_QUERY_LENGTH + 1} characters.
        </p>
      )}
      {searching && !notes.length && (
        <div className="grid min-h-24 shrink-0 place-items-center px-4 py-4 text-sm sm:min-h-28 sm:px-6">
          {loading ? (
            <div
              role="status"
              aria-label="Searching"
              className="flex w-full flex-col gap-5 py-2 sm:gap-6"
            >
              <Skeleton className="h-6 w-full rounded-md sm:h-7" />
              <Skeleton className="h-6 w-[88%] rounded-md sm:h-7" />
              <Skeleton className="h-6 w-[64%] rounded-md sm:h-7" />
            </div>
          ) : error ? (
            <Alert
              variant="destructive"
              className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left"
            >
              <AlertTitle className="min-w-0 whitespace-normal">
                Couldn’t load search results.
              </AlertTitle>
              <Button variant="secondary" onClick={onRetry}>
                Try again
              </Button>
            </Alert>
          ) : results ? (
            <p role="status" className="text-muted-foreground">
              No results found.
            </p>
          ) : null}
        </div>
      )}
    </>
  );
}

type HighlightedTextProps = {
  children: string;
  query: string;
  maxLength?: number;
};

function HighlightedText({ children, query, maxLength }: HighlightedTextProps) {
  // Truncate text if maxLength is provided
  const displayText =
    maxLength && children.length > maxLength
      ? `${children.slice(0, maxLength)}...`
      : children;

  if (!query || query.length < MIN_QUERY_LENGTH) {
    return <>{displayText}</>;
  }

  const queryWords = query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  if (queryWords.length === 0) {
    return <>{children}</>;
  }

  const regex = new RegExp(
    `(${queryWords
      .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|")})`,
    "gi",
  );

  const parts = displayText.split(regex);

  return (
    <>
      {parts.map((part, index) => {
        const isMatch = queryWords.some(
          (word) => part.toLowerCase() === word.toLowerCase(),
        );
        return isMatch ? (
          <mark
            key={`${part}-${index}`}
            className="bg-transparent font-normal text-inherit"
          >
            {part}
          </mark>
        ) : (
          part
        );
      })}
    </>
  );
}
