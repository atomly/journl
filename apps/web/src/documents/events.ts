import { z } from "zod/v4";

/**
 * Everything the document event stream can tell a browser.
 *
 * The `type` says what happened, and each consumer handles only the types it
 * cares about: the editor follows `revision`, the page title follows `title`.
 * To add an event, add it here, publish it in the transaction that makes the
 * change, and give it a reader in `event-stream.ts`.
 */
export const zDocumentEvent = z.discriminatedUnion("type", [
  /** The writing changed. */
  z.object({
    documentId: z.uuid(),
    /** Latest revision that older pending edits must be checked against. */
    guardedRevision: z.number().int().nonnegative().optional(),
    revision: z.number().int().nonnegative(),
    type: z.literal("revision"),
    /** Yjs update from the previous revision. Absent when the browser must sync. */
    update: z.base64().optional(),
  }),
  /** The page that shows this document was renamed. */
  z.object({
    documentId: z.uuid(),
    title: z.string(),
    type: z.literal("title"),
    updatedAt: z.string(),
  }),
  /** A journal entry became a page, so its date now points at another document. */
  z.object({ documentId: z.uuid(), type: z.literal("moved") }),
]);

export type DocumentEvent = z.infer<typeof zDocumentEvent>;
export type DocumentEventType = DocumentEvent["type"];
