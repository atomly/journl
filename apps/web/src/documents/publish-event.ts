import { broker } from "@acme/db/broker";
import type { TRPCContext } from "~/trpc/trpc";
import { type DocumentEvent, zDocumentEvent } from "./events";

/**
 * Announce a save. It is delivered only if the transaction commits.
 * An edit that does not fit is left out, and browsers read it instead.
 */
export async function publishDocumentEvent(
  tx: TRPCContext["db"],
  event: DocumentEvent,
) {
  let message = JSON.stringify(event);
  if (Buffer.byteLength(message) > broker.maxBytes)
    message = JSON.stringify({ ...event, update: undefined });
  await broker.publish(message, tx);
}

/** Read a message, ignoring anything that is not about a save. */
export function parseDocumentEvent(message: string): DocumentEvent | undefined {
  try {
    return zDocumentEvent.safeParse(JSON.parse(message)).data;
  } catch {
    return undefined;
  }
}
