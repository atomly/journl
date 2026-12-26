import { createDocumentSnapshot } from "@acme/better-editor/collaboration";
import { journlDocument } from "./definition";

/**
 * The saved copy of a document that has no blocks yet: one empty paragraph.
 *
 * It is the same every time for the same document ID. The first keystrokes in
 * two tabs land in one paragraph. The paragraph is stored with the first edit.
 */
export const emptySnapshot = (documentId: string) =>
  createDocumentSnapshot({ definition: journlDocument, documentId });
