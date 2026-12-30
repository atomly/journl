import { z } from "zod/v4";

/**
 * A document was saved. Its stream carries nothing else. For what happens to
 * pages and entries, see `events/definitions.ts`.
 */
export const zDocumentEvent = z.object({
  documentId: z.uuid(),
  revision: z.number().int().nonnegative(),
  type: z.literal("revision"),
  /** The change since the revision before. Absent when the browser must sync. */
  update: z.base64().optional(),
});

export type DocumentEvent = z.infer<typeof zDocumentEvent>;
