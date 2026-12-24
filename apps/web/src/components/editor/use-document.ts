"use client";

import type { DocumentSnapshot } from "@acme/better-editor/collaboration/document-transport";
import { useCollaborativeDocument } from "@acme/better-editor/ui/use-collaborative-document";
import { useSaveState } from "@acme/better-editor/ui/use-save-state";
import { journlDocument } from "@acme/document/definition";
import { useEffect, useEffectEvent, useMemo } from "react";
import type { DocumentWriter } from "~/ai/client/document-edit-session";
import type { DocumentEvent } from "~/documents/events";
import { useWorkspaceId, workspacePath } from "~/workspaces/navigation";
import { useEditorWrites } from "./editor-writes";

/**
 * Edit a saved document of Journl, live with other tabs, people and agents.
 *
 * It can be edited at once, and offline. The header explains problems, see
 * `SaveStatus`.
 *
 * @param snapshot - The saved copy that came with the page or journal date.
 * @param options.href - The page or journal date that shows it.
 * @param options.onEvent - Hears what happens to the document, see
 *   `documents/events.ts`. The editor shows edits by itself.
 */
export function useDocument(
  snapshot: DocumentSnapshot,
  { href, onEvent }: { href: string; onEvent?(event: DocumentEvent): void },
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

  const path = workspacePath(href, useWorkspaceId());
  useEffect(() => writes.open(documentId, path), [documentId, path, writes]);

  const heard = useEffectEvent((event: DocumentEvent) => onEvent?.(event));
  useEffect(
    () => follow(documentId, (event) => heard(event)),
    [documentId, follow],
  );

  const { error } = useSaveState(storage);
  const problem = error?.documentId === documentId ? error.kind : undefined;

  const { flush, writer } = useMemo(() => {
    const flush = async () => {
      try {
        await document.flush();
      } catch (cause) {
        throw new Error("Wait for your edits to finish saving.", { cause });
      }
    };
    return {
      flush,
      writer: { documentId, prepare: flush } satisfies DocumentWriter,
    };
  }, [document, documentId]);

  return {
    document,
    /** False after a problem that trying again cannot solve. */
    editable:
      error?.kind !== "outdated" && (!problem || problem === "unreachable"),
    /**
     * Save everything typed so far.
     *
     * @throws If that is not possible right now.
     */
    flush,
    /** The document was deleted, or belongs to someone else now. */
    missing: problem === "missing",
    /** Lets an agent save to this document. */
    writer,
  };
}
