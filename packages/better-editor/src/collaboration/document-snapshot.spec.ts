import { expect, test } from "vitest";
import { openReplica } from "../engine/collaboration";
import { testDocument } from "../testing/contract";
import { createDocumentSnapshot } from "./document-snapshot";
import { decodeBytes } from "./document-transport";
import { firstBlockId } from "./first-block-id";

const documentId = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a7f9b3c";
const emptyDocument = (id: string) =>
  createDocumentSnapshot({ definition: testDocument, documentId: id });

test("every process builds the same empty document for an ID", () => {
  expect(emptyDocument(documentId)).toEqual(emptyDocument(documentId));
  const doc = openReplica({
    definition: testDocument,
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
