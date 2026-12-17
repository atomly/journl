import { sql } from "@acme/db";
import { z } from "zod/v4";
import type { TRPCContext } from "~/trpc/trpc";
import type { DocumentEventType } from "./events";

/** PostgreSQL channel shared by every document and event type. */
export const documentEventChannel = "journl_document_event";

const zDocumentSignal = z.object({
  documentId: z.uuid(),
  type: z.enum(["revision", "title", "moved"] satisfies DocumentEventType[]),
});

/**
 * What travels through PostgreSQL: which document changed, and how. Content
 * stays out because notifications are limited to 8000 bytes, and because each
 * stream must check access before it reads anything.
 */
export type DocumentSignal = z.infer<typeof zDocumentSignal>;

/** Announce a change. PostgreSQL delivers it only if the transaction commits. */
export async function publishDocumentEvent(
  tx: TRPCContext["db"],
  signal: DocumentSignal,
) {
  await tx.execute(
    sql`select pg_notify(${documentEventChannel}, ${JSON.stringify(signal)})`,
  );
}

/** Read a notification payload, ignoring anything this version does not know. */
export function parseDocumentSignal(
  payload: string,
): DocumentSignal | undefined {
  try {
    return zDocumentSignal.safeParse(JSON.parse(payload)).data;
  } catch {
    return undefined;
  }
}
