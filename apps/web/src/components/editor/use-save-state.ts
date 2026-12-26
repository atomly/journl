"use client";

import type { SaveProblem as DocumentProblem } from "@acme/better-editor/collaboration";
import { useEffect, useSyncExternalStore } from "react";
import { useSaveState as useDocumentSaveState } from "~/documents/client";
import { useOnline } from "~/hooks/use-online";
import type { PageTitle } from "./page-titles";
import { useWriting } from "./writing-provider";

/** What stops someone from writing or saving, for the header to show. */
export type SaveProblem = Omit<DocumentProblem, "kind"> & {
  /**
   * Those of a document, and two more:
   *
   * - `title not saved`: the title of a page did not go through.
   * - `unreadable`: a journal entry can't be shown. It has not been changed.
   */
  kind: DocumentProblem["kind"] | "title not saved" | "unreadable";
  /** Absent if it is tried again without asking, or if that can't help. */
  tryAgain?(): void;
};

const NO_TITLES: readonly PageTitle[] = [];

/** One answer for all notes and titles of this tab. */
export function useSaveState() {
  const { titles, unreadable } = useWriting();
  const documents = useDocumentSaveState();
  const isOnline = useOnline();
  const waiting = useSyncExternalStore(
    titles.subscribe,
    titles.getUnsaved,
    () => NO_TITLES,
  );
  const unreadableAt = useSyncExternalStore(
    unreadable.subscribe,
    unreadable.first,
    () => undefined,
  );
  const unsaved = documents.state === "saving" || waiting.length > 0;
  const problem = findProblem({
    document: documents.problem,
    isOnline,
    unreadableAt,
    waiting,
  });
  return {
    /** A title waits that only this tab has, because the device can't keep it. */
    onlyHere: titles.hasOnlyHere(),
    problem: problem && { ...problem, unsaved },
    state: unsaved ? "saving" : documents.state,
  } as const;
}

/** Most urgent first. Nothing else can be solved without a connection. */
function findProblem({
  document,
  isOnline,
  unreadableAt,
  waiting,
}: {
  document?: DocumentProblem;
  isOnline: boolean;
  unreadableAt?: string;
  waiting: readonly PageTitle[];
}): Omit<SaveProblem, "unsaved"> | undefined {
  const ofTitle = (title: PageTitle | undefined, kind: SaveProblem["kind"]) =>
    title && { documentId: title.documentId, href: title.address, kind };
  const titleThat = (state: "failed" | "outdated") =>
    waiting.find((title) => title.getSnapshot().state === state);

  if (!isOnline) return ofTitle(waiting[0], "offline") ?? document;
  const outdated = titleThat("outdated");
  if (outdated) return ofTitle(outdated, "outdated");
  const failed = titleThat("failed");
  // A document that stopped saving can't wait. The connection is tried again.
  if (failed && (!document || !STOPS_SAVING.has(document.kind)))
    return {
      ...ofTitle(failed, "title not saved"),
      discard: async () => failed.drop(),
      kind: "title not saved",
      tryAgain: () => void failed.retry(),
    };
  if (document) return document;
  if (unreadableAt) return { href: unreadableAt, kind: "unreadable" };
}

const STOPS_SAVING: ReadonlySet<DocumentProblem["kind"]> = new Set([
  "missing",
  "outdated",
  "refused",
]);

/** Say in the header that a journal entry can't be shown. */
export function useUnreadableEntry(href: string | undefined) {
  const { unreadable } = useWriting();
  useEffect(() => {
    if (href) return unreadable.show(href);
  }, [href, unreadable]);
}
