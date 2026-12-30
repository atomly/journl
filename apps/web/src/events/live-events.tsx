"use client";

import { type Connect, EventsProvider, useEvent } from "@acme/events/react";
import type { ReferenceTarget } from "@acme/references";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useAccountTRPC, useTRPC, useTRPCClient } from "~/trpc/react";
import { entryBecamePage, pageRenamed } from "./definitions";

/**
 * Lets components hear what happens in the workspaces of the account, and
 * reads names again that changed elsewhere. Render it once.
 */
export function LiveEvents({ children }: { children: ReactNode }) {
  const client = useTRPCClient();
  const names = useNames();
  const connect: Connect = ({ end, message }) => {
    const stream = client.events.follow.subscribe(undefined, {
      onComplete: end,
      onData: message,
      onError: end,
    });
    return () => stream.unsubscribe();
  };
  return (
    <EventsProvider connect={connect} onConnect={names.catchUp}>
      <RenamedPages />
      {children}
    </EventsProvider>
  );
}

function RenamedPages() {
  const names = useNames();
  useEvent(pageRenamed, ({ documentId }) => names.read(documentId));
  // It had the name of its day until now.
  useEvent(entryBecamePage, ({ documentId }) => names.read(documentId));
  return null;
}

/** The names of notes that this tab shows: titles, and references to a note. */
function useNames() {
  const queryClient = useQueryClient();
  const trpc = useTRPC();
  const { pages } = useAccountTRPC();
  const previews = trpc.references.getPreviews.queryKey();
  return {
    /**
     * Read what may have changed while this tab heard nothing. The names in a
     * text came with the page, so they are only read again after a pause.
     */
    catchUp({ isFirst }: { isFirst: boolean }) {
      void queryClient.invalidateQueries({
        queryKey: pages.getTitle.queryKey(),
      });
      if (isFirst) return;
      void queryClient.invalidateQueries({ queryKey: previews });
    },
    /** Read the name of one note again, wherever it shows. */
    read(documentId: string) {
      void queryClient.invalidateQueries({
        queryKey: pages.getTitle.queryKey({ documentId }),
      });
      const shown = queryClient.getQueriesData<{
        items: { target: ReferenceTarget }[];
      }>({
        queryKey: previews,
      });
      for (const [queryKey, data] of shown)
        if (
          data?.items.some(
            ({ target }) =>
              target.kind === "document" && target.documentId === documentId,
          )
        )
          void queryClient.invalidateQueries({ exact: true, queryKey });
    },
  };
}
