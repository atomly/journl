import { firstBlockId } from "@acme/better-editor/collaboration/document-snapshot";
import { decodeBytes } from "@acme/better-editor/collaboration/document-transport";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import { expect, test } from "vitest";
import { journlDocument } from "./definition";
import { emptyDocument } from "./empty-document";

const documentId = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a7f9b3c";

test("every process builds the same empty document for an ID", () => {
  // Never change this. Two tabs that start differently can't merge their text.
  expect(emptyDocument(documentId).state).toBe(
    "AQTtvQEABwEEYm9keQMRYmV0dGVyRWRpdG9yQmxvY2sHAO29AQADCXBhcmFncmFwaCgA7b0BAAJpZAF3JGMwZDQ3M2UxLTY1YjItNDE4MC04ZDM5LWUyZjFhNTgwNjRjMwcA7b0BAQYA",
  );
  const doc = openReplica({
    definition: journlDocument,
    update: decodeBytes(emptyDocument(documentId).state),
  });
  expect(doc.blocks()).toEqual([
    expect.objectContaining({
      id: firstBlockId(documentId),
      type: "paragraph",
    }),
  ]);
  doc.destroy();
});

test("the first paragraph has its own UUID, different for each document", () => {
  const id = firstBlockId(documentId);
  expect(id).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  expect(id).not.toBe(documentId);
  expect(firstBlockId("3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a7f9b3d")).not.toBe(id);
});
