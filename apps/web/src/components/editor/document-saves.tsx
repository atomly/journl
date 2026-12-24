"use client";

import { sendUnsentEdits } from "@acme/better-editor/collaboration/collaborative-document";
import { journlDocument } from "@acme/document/definition";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { invalidateDocumentReferences } from "~/components/references/invalidate-document-references";
import { useTRPC } from "~/trpc/react";
import { useEditorWrites } from "./editor-writes";

/** Typing saves several times per second. Refresh other views less often. */
const REFRESH_MS = 1000;

/**
 * Sends the edits that closed tabs left on this device, and keeps what the
 * rest of the app shows in step with saved documents. Render it once.
 */
export function DocumentSaves() {
  const documents = useEditorWrites()?.documents;
  const queryClient = useQueryClient();
  const trpc = useTRPC();

  useEffect(() => {
    if (documents)
      void sendUnsentEdits({ ...documents, definition: journlDocument });
  }, [documents]);

  useEffect(() => {
    if (!documents) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      timer = undefined;
      invalidateDocumentReferences(queryClient, trpc);
      // On the next visit. The journal must not change while it is edited.
      for (const queryKey of [
        trpc.journal.getEntries.infiniteQueryKey(),
        trpc.journal.getTimeline.infiniteQueryKey(),
      ])
        void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
    };
    const stop = documents.onSaved(() => {
      timer ??= setTimeout(refresh, REFRESH_MS);
    });
    return () => {
      stop();
      if (timer === undefined) return;
      clearTimeout(timer);
      refresh();
    };
  }, [documents, queryClient, trpc]);

  return null;
}
