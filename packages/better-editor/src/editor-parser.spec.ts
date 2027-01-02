import { expect, test } from "vitest";
import { createEditorParser } from ".";
import { parseBlock, testDocument } from "./testing/contract";
import { createMemoryDocuments } from "./testing/memory-documents";

const parser = createEditorParser({ definition: testDocument });
const blocks = [
  parseBlock({
    content: "Plan",
    id: "title",
    props: { level: 2 },
    type: "heading",
  }),
  parseBlock({ content: "For today", id: "text", type: "paragraph" }),
];

test("the value of new blocks is the same every time, and opens with them", async () => {
  const value = parser.toValue(blocks);
  expect(parser.toValue(blocks)).toEqual(value);
  expect(value.revision).toBe(0);

  const { documents, values } = createMemoryDocuments({
    definition: testDocument,
  });
  values.set("copy", value);
  const editor = await documents.open("copy");
  expect(parser.toMarkdown(editor.getBlocks())).toBe("## Plan\n\nFor today");
});

test("blocks and changes from elsewhere are checked", () => {
  expect(parser.blockSchema.safeParse(blocks[0]).success).toBe(true);
  expect(
    parser.blockSchema.safeParse({ id: "a", type: "unknown" }).success,
  ).toBe(false);
  expect(
    parser.operationSchema.safeParse({ id: "a", type: "remove" }).success,
  ).toBe(true);
  expect(parser.operationSchema.safeParse({ type: "remove" }).success).toBe(
    false,
  );
});
