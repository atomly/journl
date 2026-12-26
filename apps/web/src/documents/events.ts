import { defineDocumentEvent } from "@acme/better-editor/collaboration";
import { z } from "zod/v4";

/**
 * The document belongs somewhere else now: a journal entry became a page, or it
 * went to another workspace. Its date can point at another document.
 */
export const documentMoved = defineDocumentEvent("moved");

/**
 * The notes that a document mentions, and when each changed last. Sent when one
 * of them gets another name. The browser then asks for the names it lacks.
 */
export const mentionsChanged = defineDocumentEvent(
  "mentions",
  z.object({
    notes: z.array(
      z.object({
        documentId: z.uuid(),
        kind: z.enum(["page", "journal"]),
        updatedAt: z.string(),
      }),
    ),
  }),
);

/** The page has another title now. `updated_at` is later each time. */
export const titleChanged = defineDocumentEvent(
  "title",
  z.object({ title: z.string(), updated_at: z.string() }),
);
