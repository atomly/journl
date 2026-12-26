import { sql } from "@acme/db";
import { z } from "zod/v4";
import type { TRPCContext } from "~/trpc/trpc";

/** PostgreSQL channel shared by every document and event type. */
export const documentEventChannel = "journl_document_event";

/** PostgreSQL refuses a notification of this many bytes or more. */
const PAYLOAD_LIMIT = 8000;

const zDocumentSignal = z.discriminatedUnion("type", [
  z.object({
    documentId: z.uuid(),
    revision: z.number().int().nonnegative(),
    type: z.literal("revision"),
    /** The change since the revision before. Absent if it is too large. */
    update: z.base64().optional(),
  }),
  z.object({ documentId: z.uuid(), type: z.literal("title") }),
  z.object({ documentId: z.uuid(), type: z.literal("moved") }),
  z.object({ documentId: z.uuid(), type: z.literal("mentions") }),
]);

/**
 * What travels through PostgreSQL: which document changed, and how. Each stream
 * checks access before it passes anything on.
 */
export type DocumentSignal = z.infer<typeof zDocumentSignal>;

/**
 * Announce a change. PostgreSQL delivers it only if the transaction commits.
 * An edit that does not fit is left out, and browsers read it instead.
 */
export async function publishDocumentEvent(
  tx: TRPCContext["db"],
  signal: DocumentSignal,
) {
  let payload = JSON.stringify(signal);
  if (Buffer.byteLength(payload) >= PAYLOAD_LIMIT)
    payload = JSON.stringify({ ...signal, update: undefined });
  await tx.execute(sql`select pg_notify(${documentEventChannel}, ${payload})`);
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
