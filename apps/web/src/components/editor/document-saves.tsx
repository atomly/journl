"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { invalidateDocumentReferences } from "~/components/references/invalidate-document-references";
import { useDocuments } from "~/documents/client";
import { useTRPC } from "~/trpc/react";
import { usePageTitles } from "./writing-provider";

/** Typing saves several times per second. Refresh other views less often. */
const REFRESH_MS = 1000;

/** Keeps what the rest of the app shows in step with saved notes. Render it once. */
export function DocumentSaves() {
  const { onSaved } = useDocuments();
  const titles = usePageTitles();
  const queryClient = useQueryClient();
  const trpc = useTRPC();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      timer = undefined;
      invalidateDocumentReferences(queryClient, trpc);
      // On the next visit. The journal must not change while it is edited.
      void queryClient.invalidateQueries({
        queryKey: trpc.journal.getFeed.infiniteQueryKey(),
        refetchType: "none",
      });
    };
    const stop = onSaved(() => {
      timer ??= setTimeout(refresh, REFRESH_MS);
    });
    return () => {
      stop();
      if (timer === undefined) return;
      clearTimeout(timer);
      refresh();
    };
  }, [onSaved, queryClient, trpc]);

  useEffect(
    () =>
      titles.onSaved(() => {
        invalidateDocumentReferences(queryClient, trpc);
        // It is searched by name, and the last changed page comes first.
        void queryClient.invalidateQueries({
          queryKey: trpc.pages.getAll.pathKey(),
        });
      }),
    [queryClient, titles, trpc],
  );

  return null;
}
