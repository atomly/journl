import { and, eq } from "@acme/db";
import { Document } from "@acme/db/schema";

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

/** Match one document, only if the user may edit it. */
export function editableDocument(documentId: string, userId: string) {
  return and(eq(Document.id, documentId), canEditDocument(userId));
}
