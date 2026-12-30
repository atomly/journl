"use client";

import {
  NotSavedError,
  type SaveError,
} from "@acme/better-editor/collaboration/collaborative-document";
import type { DocumentSnapshot } from "@acme/better-editor/collaboration/document-transport";
import { useCollaborativeDocument } from "@acme/better-editor/ui/use-collaborative-document";
import { useSaveState } from "@acme/better-editor/ui/use-save-state";
import { journlDocument } from "@acme/document/definition";
import { useEffect, useEffectEvent, useMemo } from "react";
import type { DocumentWriter } from "~/ai/client/document-edit-session";
import type { DocumentEvent } from "~/documents/events";
import { useEditorWrites } from "./editor-writes";

/** For a dialog that needs all writing on the server first. */
const NOT_SAVED: Record<SaveError["kind"], string> = {
  missing: "This document is no longer available.",
  outdated: "This tab is running an older version of Journl. Reload it first.",
  refused: "Your last edits could not be saved. Close this to review them.",
  unreachable:
    "Your last edits are not saved yet. Check your connection and try again.",
};

/**
 * Edit a saved document of Journl, live with other tabs, people and agents.
 *
 * It can be edited at once, and offline. The header explains problems, see
 * `SaveStatus`.
 *
 * @param snapshot - The saved copy that came with the page or journal date.
 * @param options.href - The page or journal date that shows it.
 * @param options.onSaved - Hears the revision that is saved, at first and after
 *   each change by anyone. The editor shows the changes by itself.
 */
export function useDocument(
  snapshot: DocumentSnapshot,
  { href, onSaved }: { href: string; onSaved?(revision: number): void },
) {
  const { documentId } = snapshot;
  const writes = useEditorWrites();
  if (!writes) throw new Error("Documents need a signed-in editor owner");
  const { follow, storage, transport } = writes.documents;
  const document = useCollaborativeDocument({
    definition: journlDocument,
    snapshot,
    storage,
    transport,
  });

  useEffect(() => writes.open(documentId, href), [documentId, href, writes]);

  const heard = useEffectEvent((event: DocumentEvent) =>
    onSaved?.(event.revision),
  );
  useEffect(
    () => follow(documentId, (event) => heard(event)),
    [documentId, follow],
  );

  const { error } = useSaveState(storage);
  const problem = error?.documentId === documentId ? error.kind : undefined;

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
      writer: { documentId, prepare: saveNow } satisfies DocumentWriter,
    };
  }, [document, documentId]);

  return {
    document,
    /** False after a problem that trying again cannot solve. */
    editable:
      error?.kind !== "outdated" && (!problem || problem === "unreachable"),
    /** The document was deleted, or belongs to someone else now. */
    missing: problem === "missing",
    /**
     * Save everything typed so far.
     *
     * @throws With a message for the reader, if that is not possible right now.
     */
    saveNow,
    /** Lets an agent save to this document. */
    writer,
  };
}
