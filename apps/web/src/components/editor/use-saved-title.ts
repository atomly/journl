"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import type { RouterOutputs } from "~/trpc";
import { useAccountTRPC } from "~/trpc/react";

type SavedTitle = NonNullable<RouterOutputs["pages"]["getTitle"]>;

/**
 * Hear the title that the page of an open document has now, and each new one.
 * A journal entry has none until it becomes a page.
 */
export function useSavedTitle(
  documentId: string,
  onTitle: (title: SavedTitle) => void,
) {
  const { pages } = useAccountTRPC();
  const { data } = useQuery(pages.getTitle.queryOptions({ documentId }));
  const heard = useEffectEvent(onTitle);
  useEffect(() => {
    if (data) heard(data);
  }, [data]);
}
