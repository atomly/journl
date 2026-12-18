import { applyDocumentOperations, type DocumentBlock } from "@acme/document";
import { expect, test } from "vitest";
import { documentSaveTransactions } from "./save-transactions";

test("surviving children move before a deleted ancestor cascades", () => {
  const before: DocumentBlock[] = [
    {
      children: [{ id: "child", type: "paragraph" }],
      id: "parent",
      type: "paragraph",
    },
  ];
  const operations = [
    { afterId: null, id: "child", parentId: null, type: "move" as const },
    { id: "parent", type: "remove" as const },
  ];
  const after = applyDocumentOperations(before, operations);
  expect(documentSaveTransactions(before, after)).toEqual([
    expect.objectContaining({
      args: expect.objectContaining({ id: "child", parent_id: null }),
      type: "block_upsert",
    }),
    { args: { id: "parent" }, type: "block_remove" },
  ]);
  expect(documentSaveTransactions(after, after)).toEqual([]);
});
