"use client";
import type { ReferencePreviewData, ReferenceTarget } from "@acme/references";
import { useQueryClient } from "@tanstack/react-query";
import { useDocumentEvent } from "~/documents/client";
import { mentionsChanged } from "~/documents/events";
import { useTRPC } from "~/trpc/react";

type PreviewItem = { preview: ReferencePreviewData; target: ReferenceTarget };

/**
 * Keep the names that a note shows of other notes up to date while it is open.
 *
 * The events carry no names. When one says that a note changed after its name
 * was read, the name is asked for again. That is one request, however many
 * references show it.
 *
 * @param documentId - The open note that mentions the others.
 */
export function useMentionedNames(documentId: string) {
  const queryClient = useQueryClient();
  const trpc = useTRPC();
  useDocumentEvent(mentionsChanged, documentId, (event) => {
    const notes = new Map(event.notes.map((note) => [note.documentId, note]));
    const isOlder = ({ preview, target }: PreviewItem) => {
      if (target.kind !== "document" || preview.status !== "ready")
        return false;
      const note = notes.get(target.documentId);
      return (
        note !== undefined &&
        (preview.kind !== note.kind ||
          (preview.metadataUpdatedAt ?? "") < note.updatedAt)
      );
    };
    const previews = queryClient.getQueriesData<{ items: PreviewItem[] }>({
      queryKey: trpc.references.getPreviews.queryKey(),
    });
    for (const [queryKey, data] of previews)
      if (data?.items.some(isOlder))
        void queryClient.invalidateQueries({ exact: true, queryKey });
  });
}
