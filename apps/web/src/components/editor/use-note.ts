"use client";

import {
  type DocumentSnapshot,
  NotSavedError,
} from "@acme/better-editor/collaboration";
import { useMemo } from "react";
import type { DocumentWriter } from "~/ai/client/document-edit-session";
import { useDocument } from "~/documents/client";

/** For a dialog that needs all writing on the server first. */
const NOT_SAVED: Record<NotSavedError["kind"], string> = {
  missing: "This document is no longer available.",
  outdated: "This tab is running an older version of Journl. Reload it first.",
  refused: "Your last edits could not be saved. Close this to review them.",
  unreachable:
    "Your last edits are not saved yet. Check your connection and try again.",
};

/**
 * Open a note, live with other tabs, people and agents. The header explains
 * problems, see `SaveStatus`.
 *
 * @param snapshot - The saved copy that came with the page or journal date.
 * @param options.href - The address of the journal date, because several of them
 *   show on one page.
 */
export function useNote(
  snapshot: DocumentSnapshot,
  options?: { href: string },
) {
  const note = useDocument(snapshot, options);
  const { document } = note;
  const { saveNow, writer } = useMemo(() => {
    const saveNow = async () => {
      try {
        await document.saveNow();
      } catch (cause) {
        if (!(cause instanceof NotSavedError)) throw cause;
        throw new Error(NOT_SAVED[cause.kind], { cause });
      }
    };
    return {
      saveNow,
      writer: {
        documentId: document.id,
        prepare: saveNow,
      } satisfies DocumentWriter,
    };
  }, [document]);
  return {
    ...note,
    /**
     * Save everything typed so far.
     *
     * @throws With a message for the reader, if that is not possible right now.
     */
    saveNow,
    /** Lets an agent save to this note. */
    writer,
  };
}
