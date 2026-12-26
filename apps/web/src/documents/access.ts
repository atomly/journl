import { and, eq, inArray } from "@acme/db";
import { Document } from "@acme/db/schema";
import { z } from "zod/v4";

/**
 * The single rule for who may open and edit a document.
 *
 * It asks for the account, not the workspace. A tab can still have edits on
 * their way when the document moves to another workspace, and they must arrive.
 *
 * Live collaboration never decides access. It is always on, including for one
 * person with several tabs or devices. When pages gain visibility settings,
 * extend this condition and every read, write and event stream follows it.
 */
export function canEditDocument(userId: string) {
  return eq(Document.user_id, userId);
}

/** PostgreSQL throws for any other ID, and the browser would ask forever. */
const zDocumentId = z.guid();

/** Match the documents that the user may edit. An invalid ID matches none. */
export function editableDocuments(
  documentIds: readonly string[],
  userId: string,
) {
  const valid = documentIds.filter((id) => zDocumentId.safeParse(id).success);
  return and(inArray(Document.id, valid), canEditDocument(userId));
}
