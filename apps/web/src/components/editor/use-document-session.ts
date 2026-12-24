"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { invalidateDocumentReferences } from "~/components/references/invalidate-document-references";
import type { DocumentEvent } from "~/documents/events";
import { useTRPC, useTRPCClient } from "~/trpc/react";
import { useWorkspaceId, workspacePath } from "~/workspaces/navigation";
import {
  type DocumentSession,
  type DocumentSource,
  type DocumentView,
  documentSession,
  initialDocumentView,
  type SavedDocument,
} from "./document-session";
import { useEditorWrites } from "./editor-writes";

/**
 * Edit a document live, together with other tabs, people and agents.
 *
 * @param source - The place that shows the document. Must be memoized: a new
 *   object opens a new session.
 * @param on.initial - A saved snapshot to show, and edit, while this source is verified.
 * @param on.event - Reacts to events other than edits, such as a rename.
 * @param on.saved - Refreshes other views of the document. Links and previews
 *   are always refreshed.
 * @returns What to show. The header explains problems, see `SaveStatus`.
 */
export function useDocumentSession(
  source: DocumentSource,
  on: {
    initial?: SavedDocument;
    event?(event: DocumentEvent): void;
    saved?(): void;
  } = {},
): DocumentView & { flush(): Promise<void> } {
  const workspaceId = useWorkspaceId();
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
      initial: handlers.current.initial,
      onSaved() {
        invalidateDocumentReferences(queryClient, trpc);
        handlers.current.saved?.();
      },
      source: workspaceId
        ? {
            ...source,
            href: workspacePath(source.href, workspaceId),
            id: workspaceId + ":" + source.id,
          }
        : source,
      writes,
    });
    session.current = current;
    return current.listen({
      event: (event) => handlers.current.event?.(event),
      view: setView,
    });
  }, [api, queryClient, source, trpc, writes, workspaceId]);

  return {
    ...view,
    async flush() {
      if (!session.current)
        throw new Error("Wait for this document to finish loading.");
      await session.current.flush();
    },
  };
}
