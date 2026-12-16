"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { invalidateDocumentReferences } from "~/components/references/invalidate-document-references";
import type { DocumentEvent } from "~/documents/events";
import { useTRPC, useTRPCClient } from "~/trpc/react";
import {
  type DocumentSession,
  type DocumentSource,
  type DocumentView,
  documentSession,
  initialDocumentView,
} from "./document-session";
import { useEditorWrites } from "./editor-writes";
import { showMergeNotice } from "./merge-notice";

/**
 * Edit a document live, together with other tabs, people and agents.
 *
 * @param source - The place that shows the document. Must be memoized: a new
 *   object opens a new session.
 * @param on.event - Reacts to events other than edits, such as a rename.
 * @param on.saved - Refreshes other views of the document. Links and previews
 *   are always refreshed.
 * @returns What to show, plus the actions a user can take.
 */
export function useDocumentSession(
  source: DocumentSource,
  on: { event?(event: DocumentEvent): void; saved?(): void } = {},
): DocumentView & { discard(): void; flush(): Promise<void> } {
  const api = useTRPCClient();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const writes = useEditorWrites();
  const [view, setView] = useState(initialDocumentView);
  const session = useRef<DocumentSession>(undefined);
  const handlers = useRef(on);
  handlers.current = on;

  useLayoutEffect(() => {
    if (!writes) return;
    const current = documentSession({
      api,
      onSaved() {
        invalidateDocumentReferences(queryClient, trpc);
        handlers.current.saved?.();
      },
      source,
      writes,
    });
    session.current = current;
    return current.listen({
      event: (event) => handlers.current.event?.(event),
      merged: (outcome) =>
        showMergeNotice(source.id, outcome, (ids) => current.remove(ids)),
      view: setView,
    });
  }, [api, queryClient, source, trpc, writes]);

  return {
    ...view,
    discard: () => session.current?.discard(),
    async flush() {
      if (!session.current)
        throw new Error("Wait for this document to finish loading.");
      await session.current.flush();
    },
  };
}
