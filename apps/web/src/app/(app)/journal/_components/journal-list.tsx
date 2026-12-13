"use client";

import { Button } from "@acme/ui/button";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type React from "react";
import { useEffect, useMemo } from "react";
import { Virtuoso } from "react-virtuoso";
import { useAppLayout } from "~/app/_components/app-layout-provider";
import { useAppPreferences } from "~/components/preferences/app-preferences-provider";
import { useShellReady } from "~/components/ui/use-shell-viewport";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import type { JournalListEntry } from "~/trpc";
import {
  journalEntriesOptions,
  journalTimelineOptions,
} from "~/trpc/options/journal-entries-query-options";
import { useTRPC } from "~/trpc/react";
import {
  JournalEntryEditor,
  JournalEntryHeader,
  JournalEntryProvider,
  JournalEntryWrapper,
} from "./journal-entry-editor";
import { JournalEntrySkeleton } from "./journal-entry-skeleton";
import { JournalListSkeleton } from "./journal-list-skeleton";

type JournalListProps = Omit<
  React.ComponentProps<typeof Virtuoso>,
  "data" | "endReached" | "increaseViewportBy" | "itemContent" | "components"
>;

export function JournalList(props: JournalListProps) {
  const { preferences } = useAppPreferences();
  const isEntriesOnly = preferences.journalTimelineView === "entries";

  return isEntriesOnly ? (
    <JournalEntries {...props} />
  ) : (
    <JournalTimeline {...props} />
  );
}

export function JournalEntries(props: JournalListProps) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const queryOptions = journalEntriesOptions(trpc);
  const { status, data, error, fetchNextPage, hasNextPage, isFetching } =
    useInfiniteQuery({
      ...queryOptions,
      gcTime: 0,
    });

  return (
    <VirtualizedJournalList
      {...props}
      data={data}
      error={error}
      fetchNextPage={fetchNextPage}
      hasNextPage={hasNextPage ?? false}
      isFetching={isFetching}
      onCreateAction={(newEntry) => {
        queryClient.setQueryData(queryOptions.queryKey, (old) => {
          const pages = [...(old?.pages ?? [])];
          if (pages.length === 0) {
            return {
              ...old,
              pageParams: [...(old?.pageParams ?? [])],
              pages,
            };
          }

          let didReplace = false;
          const updatedPages = pages.map((page) => ({
            ...page,
            timeline: page.timeline.map((entry) => {
              if (entry.date === newEntry.date) {
                didReplace = true;
                return newEntry;
              }
              return entry;
            }),
          }));

          if (!didReplace) {
            const [firstPage, ...restPages] = updatedPages;
            if (firstPage) {
              return {
                ...old,
                pageParams: [...(old?.pageParams ?? [])],
                pages: [
                  {
                    ...firstPage,
                    timeline: [newEntry, ...firstPage.timeline],
                  },
                  ...restPages,
                ],
              };
            }
          }

          return {
            ...old,
            pageParams: [...(old?.pageParams ?? [])],
            pages: updatedPages,
          };
        });
      }}
      status={status}
    />
  );
}

export function JournalTimeline(props: JournalListProps) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const queryOptions = journalTimelineOptions(trpc);
  const { status, data, error, fetchNextPage, hasNextPage, isFetching } =
    useInfiniteQuery({
      ...queryOptions,
      gcTime: 0,
    });

  return (
    <VirtualizedJournalList
      {...props}
      data={data}
      error={error}
      fetchNextPage={fetchNextPage}
      hasNextPage={hasNextPage ?? false}
      isFetching={isFetching}
      onCreateAction={(newEntry) => {
        queryClient.setQueryData(queryOptions.queryKey, (old) => ({
          ...old,
          pageParams: [...(old?.pageParams ?? [])],
          pages: [...(old?.pages ?? [])].map((page) => {
            return {
              ...page,
              timeline: page.timeline.map((entry) =>
                entry.date === newEntry.date ? newEntry : entry,
              ),
            };
          }),
        }));
      }}
      status={status}
    />
  );
}

type VirtualizedJournalListProps = JournalListProps & {
  status: "pending" | "error" | "success";
  data:
    | {
        pages: Array<{ timeline: JournalListEntry[] }>;
      }
    | undefined;
  error: { message?: string } | null;
  fetchNextPage: () => Promise<unknown>;
  hasNextPage: boolean;
  isFetching: boolean;
  onCreateAction: (newEntry: JournalListEntry) => void;
};

function VirtualizedJournalList({
  status,
  data,
  error,
  fetchNextPage,
  hasNextPage,
  isFetching,
  onCreateAction,
  ...rest
}: VirtualizedJournalListProps) {
  const { setView } = useJournlAgent();
  const { scrollElement } = useAppLayout();
  const ready = useShellReady();

  const entries = useMemo(
    () =>
      data?.pages.reduce(
        (acc, page, index) => {
          for (const entry of page.timeline) {
            if (new Date(`${entry.date}T00:00:00`) > new Date()) {
              continue;
            }
            acc.push({ ...entry, pageIndex: index });
          }
          return acc;
        },
        [] as (JournalListEntry & { pageIndex: number })[],
      ) ?? [],
    [data],
  );

  useEffect(() => {
    setView({
      name: "journal",
    });
    return () => {
      setView({
        name: "other",
      });
    };
  }, [setView]);

  // The prefetched result may arrive before hydration. Keep the same
  // placeholders until the browser can measure its scroll container.
  if (!ready || !scrollElement || status === "pending") {
    return <JournalListSkeleton />;
  }

  if (status === "error" && !data) {
    return (
      <div className="mx-auto flex h-full max-w-4xl flex-1 flex-col items-center justify-center gap-y-6 text-center md:gap-y-8">
        <div>
          <div>Sorry, something went wrong.</div>
          <div>Please try again.</div>
        </div>
        {error?.message && (
          <code className="text-destructive/80 text-sm">
            Error: {error?.message}
          </code>
        )}
        <Button onClick={() => void fetchNextPage()}>Try again</Button>
      </div>
    );
  }

  return (
    <Virtuoso
      computeItemKey={(_, entry) => entry.date}
      customScrollParent={scrollElement}
      data={entries}
      endReached={() => {
        if (hasNextPage && !isFetching && !error) {
          void fetchNextPage();
        }
      }}
      // Mount roughly one screen in either direction so sessions can catch
      // up before their rows appear, including when scrolling back.
      increaseViewportBy={800}
      // Replace both placeholders together, including Virtuoso's first measurement.
      initialItemCount={Math.min(2, entries.length)}
      itemContent={(_, entry) => (
        <JournalEntryProvider entry={entry}>
          <JournalEntryWrapper className="border-b pt-8 pb-20">
            {"contentReadError" in entry && entry.contentReadError ? (
              <div
                className="space-y-4"
                data-editor-heading
                data-journal-content-unavailable
              >
                <JournalEntryHeader />
                <p role="status" className="text-muted-foreground text-sm">
                  This entry could not be opened safely. Its saved content is
                  unchanged. Other entries are still available.
                </p>
              </div>
            ) : (
              <JournalEntryEditor
                onCreateAction={onCreateAction}
                previewBlocks={"blocks" in entry ? (entry.blocks ?? []) : []}
              >
                <JournalEntryHeader data-editor-heading linkDate />
              </JournalEntryEditor>
            )}
          </JournalEntryWrapper>
        </JournalEntryProvider>
      )}
      components={{
        Footer: () => (
          <JournalListFooter
            className="mt-8 pb-28"
            hasNextPage={hasNextPage}
            isFetching={isFetching}
            error={error}
            onRetry={() => void fetchNextPage()}
          />
        ),
      }}
      {...rest}
    />
  );
}

type JournalListFooterProps = Omit<React.ComponentProps<"div">, "children"> & {
  hasNextPage: boolean;
  isFetching: boolean;
  error: { message?: string } | null;
  onRetry: () => void;
};

function JournalListFooter({
  hasNextPage,
  isFetching,
  error,
  onRetry,
  ...rest
}: JournalListFooterProps) {
  if (error) {
    return (
      <div {...rest}>
        <div
          role="status"
          className="flex flex-col items-center gap-3 text-center"
        >
          <p>
            Couldn’t load older entries. Your loaded entries are still here.
          </p>
          <Button disabled={isFetching} onClick={onRetry}>
            {isFetching ? "Retrying…" : "Try again"}
          </Button>
        </div>
      </div>
    );
  }
  if (isFetching && hasNextPage) {
    return <JournalEntrySkeleton data-reading-surface hasContent {...rest} />;
  }

  if (hasNextPage) return null;

  return (
    <div {...rest}>
      <div className="flex h-full items-center justify-center text-muted-foreground text-sm">
        There are no more entries to load
      </div>
    </div>
  );
}
