import { seedCollaborationState } from "@acme/better-editor/engine/collaboration";
import { journlDocument } from "./definition";
import { parseBlock } from "./schema";

/**
 * The ID of a new document's first paragraph.
 *
 * Block IDs are unique across all documents, so the paragraph cannot reuse a
 * fixed ID. Each hex digit of the document ID is inverted, and the UUID
 * version and variant digits are restored. Different documents get different
 * IDs, and the result never equals the document ID.
 */
export function emptyParagraphId(documentId: string) {
  const digits = documentId.replace(/[0-9a-f]/gi, (digit) =>
    (15 - Number.parseInt(digit, 16)).toString(16),
  );
  // Keep it a version 4 UUID with the RFC 4122 variant.
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      digits,
    )
  )
    return digits;
  const variant = (8 | (Number.parseInt(digits[19] ?? "0", 16) & 3)).toString(
    16,
  );
  return `${digits.slice(0, 14)}4${digits.slice(15, 19)}${variant}${digits.slice(20)}`;
}

/**
 * The shared state of a document that has no blocks yet: one empty paragraph.
 *
 * The server and every browser compute the same bytes for the same document
 * ID. A browser can show a new date and accept typing before the server
 * reserves its document, and the first keystrokes in two tabs still land in
 * one paragraph.
 */
export function emptyDocumentState(documentId: string) {
  return seedCollaborationState({
    blocks: [
      parseBlock({ id: emptyParagraphId(documentId), type: "paragraph" }),
    ],
    definition: journlDocument,
  });
}
