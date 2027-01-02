import { createEmptyDocument } from "@acme/better-editor/collaboration/document-snapshot";
import { journlDocument } from "./definition";

/**
 * The saved copy of a document that has no blocks yet: one empty paragraph.
 *
 * It is the same every time for the same document ID. The first keystrokes in
 * two tabs land in one paragraph. The paragraph is stored with the first edit.
 */
export const emptyDocument = (documentId: string) =>
  createEmptyDocument({ definition: journlDocument, documentId });
