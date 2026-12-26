import { openReplica } from "@acme/better-editor/engine/collaboration";
import { expect, test } from "vitest";
import { z } from "zod/v4";
import { journlDocument } from "./definition";
import { emptySnapshot } from "./empty-snapshot";

const documentId = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a7f9b3c";

test("every process builds the same empty document for an ID", () => {
  expect(emptySnapshot(documentId)).toEqual(emptySnapshot(documentId));
  const doc = openReplica({
    definition: journlDocument,
    update: z.util.base64ToUint8Array(emptySnapshot(documentId).state),
  });
  expect(doc.blocks()).toEqual([
    expect.objectContaining({ content: [], type: "paragraph" }),
  ]);
  doc.destroy();
});
