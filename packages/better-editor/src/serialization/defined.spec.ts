import { expect, test } from "vitest";
import { comments, handbook } from "../testing/handbook";
import {
  createDocumentReader,
  fromTiptapDocument,
  toTiptapDocument,
} from "./tiptap";

test("custom blocks and atoms survive both directions without a UI", () => {
  const blocks = [
    {
      content: [
        { props: { label: "Ada", userId: "a" }, type: "mention" as const },
      ],
      id: "a",
      props: { tone: "warning" as const },
      type: "callout" as const,
    },
  ];
  const doc = toTiptapDocument(handbook, blocks);
  expect(fromTiptapDocument(handbook, doc)).toEqual(blocks);
  const read = createDocumentReader(handbook);
  expect(read(doc)[0]).toBe(read(doc)[0]);
  expect(() => fromTiptapDocument(comments, doc)).toThrow(/mismatch/);
});
