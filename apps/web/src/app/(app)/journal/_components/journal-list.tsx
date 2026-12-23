"use client";

import { Button } from "@acme/ui/button";
import {
  type QueryKey,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type React from "react";
import { useEffect, useMemo } from "react";
import { Virtuoso } from "react-virtuoso";
import { useAppLayout } from "~/app/_components/app-layout-provider";
import { useAppPreferences } from "~/components/preferences/app-preferences-provider";
import { useShellReady } from "~/components/ui/use-shell-viewport";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useToday } from "~/hooks/use-today";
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
import {
  type Feed,
  listEntries,
  recordEntry,
  releaseSnapshots,
} from "./list-entries";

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
  const queryOptions = useMemo(() => journalEntriesOptions(trpc), [trpc]);
  const { status, data, error, fetchNextPage, hasNextPage, isFetching } =
    useInfiniteQuery({
      ...queryOptions,
      gcTime: 0,
    });

  return (
    <VirtualizedJournalList
      {...props}
      queryKey={queryOptions.queryKey}
      data={data}
      error={error}
      fetchNextPage={fetchNextPage}
      hasNextPage={hasNextPage ?? false}
      isFetching={isFetching}
      status={status}
    />
  );
}

export function JournalTimeline(props: JournalListProps) {
  const trpc = useTRPC();
  const queryOptions = useMemo(() => journalTimelineOptions(trpc), [trpc]);
  const { status, data, error, fetchNextPage, hasNextPage, isFetching } =
    useInfiniteQuery({
      ...queryOptions,
      gcTime: 0,
    });

  return (
    <VirtualizedJournalList
      {...props}
      queryKey={queryOptions.queryKey}
      data={data}
      error={error}
      fetchNextPage={fetchNextPage}
      hasNextPage={hasNextPage ?? false}
      isFetching={isFetching}
      status={status}
    />
  );
}

type VirtualizedJournalListProps = JournalListProps & {
  queryKey: QueryKey;
  status: "pending" | "error" | "success";
  data: Feed | undefined;
  error: { message?: string } | null;
  fetchNextPage: () => Promise<unknown>;
  hasNextPage: boolean;
  isFetching: boolean;
};

function VirtualizedJournalList({
  queryKey,
  status,
  data,
  error,
  fetchNextPage,
  hasNextPage,
  isFetching,
  ...rest
}: VirtualizedJournalListProps) {
  const { setView } = useJournlAgent();
  const { scrollElement } = useAppLayout();
  const ready = useShellReady();

  const queryClient = useQueryClient();
  const pageCount = data?.pages.length ?? 0;
  useEffect(() => {
    if (pageCount < 2) return;
    const feed = queryClient.getQueryData<Feed>(queryKey);
    const released = releaseSnapshots(feed);
    // Even an unchanged write notifies the list, which would run this again.
    if (released !== feed) queryClient.setQueryData<Feed>(queryKey, released);
  }, [pageCount, queryClient, queryKey]);

  function onCreateAction(entry: JournalListEntry) {
    queryClient.setQueryData<Feed>(
      queryKey,
      (feed) => feed && recordEntry(feed, entry),
    );
  }

  const today = useToday();
  const entries = useMemo(
    () => listEntries(data?.pages ?? [], today),
    [data, today],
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
                initial={"initial" in entry ? entry.initial : undefined}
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
          <p>Couldn’t load older entries.</p>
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
        No older entries
      </div>
    </div>
  );
}
