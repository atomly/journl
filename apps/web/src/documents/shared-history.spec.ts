import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import {
  applyDocumentOperations,
  type DocumentBlock,
  documentRows,
  zDocument,
} from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { inventoryReference, parityBlocks } from "@acme/document/fixtures";
import { expect, test } from "vitest";
import history from "./shared-history.json";

// Captured on 78273968. Create a replica from these blocks, save snapshot(),
// then save the update returned by edit([move]). Both are base64 Yjs updates.
// Recreating the base in this test would lose the identities used by the move.
const original: DocumentBlock[] = [
  {
    content: [{ props: inventoryReference, type: "contentReference" }],
    id: "p",
    type: "paragraph",
  },
  {
    content: [{ styles: {}, text: "Heading", type: "text" }],
    id: "h",
    type: "heading",
  },
];
const move = { afterId: null, id: "p", parentId: "h", type: "move" as const };
test("an existing tab can move a reference after the server reopens its saved history", () => {
  const replica = createCollaborativeDocument({
    definition: journlDocument,
    update: Buffer.from(history.base, "base64"),
  });
  try {
    const base = zDocument.parse({ blocks: replica.blocks(), version: 1 });
    expect(base.blocks).toEqual(original);
    const heading = replica.blockIdentities().get("h");
    expect(heading).toBeDefined();
    const change = Buffer.from(history.move, "base64");
    replica.applyUpdate(change);
    replica.applyUpdate(change);
    expect(replica.blockIdentities().get("h")).toBe(heading);
    expect(documentRows(replica.blocks())).toEqual(
      documentRows(applyDocumentOperations(original, [move])),
    );
  } finally {
    replica.destroy();
  }
});
test("reopening the full inventory preserves the body and its shared identities", () => {
  const writer = createCollaborativeDocument({
    blocks: parityBlocks,
    definition: journlDocument,
  });
  try {
    const reader = createCollaborativeDocument({
      definition: journlDocument,
      update: writer.snapshot(),
    });
    try {
      expect(documentRows(reader.blocks())).toEqual(
        documentRows(writer.blocks()),
      );
      expect(reader.blockIdentities()).toEqual(writer.blockIdentities());
      expect(reader.stateVector()).toEqual(writer.stateVector());
    } finally {
      reader.destroy();
    }
  } finally {
    writer.destroy();
  }
});

test("replicas exchange updates starting from an old saved snapshot", () => {
  const old = createCollaborativeDocument({
    definition: journlDocument,
    update: Buffer.from(history.base, "base64"),
  });
  const next = createCollaborativeDocument({
    definition: journlDocument,
    update: old.snapshot(),
  });
  try {
    next.applyUpdate(Buffer.from(history.move, "base64"));
    old.applyUpdate(next.updateSince(old.stateVector()));
    expect(next.blockIdentities()).toEqual(old.blockIdentities());
    expect(next.blocks()).toEqual(old.blocks());
    const update = next.edit([
      {
        data: { content: "New title", type: "heading" },
        id: "h",
        type: "update",
      },
    ]);
    if (!update) throw new Error("Expected edit");
    old.applyUpdate(update);
    expect(next.blocks()).toEqual(old.blocks());
  } finally {
    next.destroy();
    old.destroy();
  }
});
