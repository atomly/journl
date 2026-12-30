"use client";

import type { Page } from "@acme/db/schema";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useEditorWrites } from "./editor-writes";
import type { PageTitle } from "./page-titles";

/** The names of pages that this tab knows. */
export function usePageTitles() {
  const writes = useEditorWrites();
  if (!writes) throw new Error("Page titles need a signed-in editor owner");
  return writes.titles;
}

/** Edit the title of the open page. It is still saved after the page closed. */
export function usePageTitle(page: Page): PageTitle {
  const titles = usePageTitles();
  const [title] = useState(() => titles.of(page));
  useEffect(() => {
    title.opened();
    return () => void title.flush();
  }, [title]);
  return title;
}

/** Rename a page where it is listed. */
export function useRename(page: Page) {
  const titles = usePageTitles();
  const [isEditing, setIsEditing] = useState(false);
  const failed = useSyncExternalStore(
    titles.subscribe,
    () => titles.failedTitle(page.document_id),
    () => undefined,
  );
  return {
    /** For `PageNameInput`, while someone changes the name or has to. */
    input:
      isEditing || failed !== undefined
        ? {
            failed: failed !== undefined,
            name: failed ?? page.title,
            onCancel() {
              setIsEditing(false);
              if (failed !== undefined) titles.of(page).drop();
            },
            onRename(name: string, from: string) {
              setIsEditing(false);
              void titles.of(page).change(from, name);
            },
          }
        : undefined,
    start: () => setIsEditing(true),
  };
}

/**
 * A page of a list with the name that this tab knows. A list loads once, and
 * the page can have another name since.
 */
export function useNamed<Named extends Page>(page: Named): Named {
  const titles = usePageTitles();
  const read = useCallback(() => titles.savedTitle(page), [page, titles]);
  const saved = useSyncExternalStore(titles.subscribe, read, () => page);
  return saved === page
    ? page
    : { ...page, title: saved.title, updated_at: saved.updated_at };
}
