import { readBlock } from "@acme/better-editor/spec/reader";
import { applyOperations, duplicateBlock } from "@acme/better-editor/spec/tree";
import { expect, test } from "vitest";
import { comments, handbook } from "../testing/handbook";

const block = readBlock(handbook, {
  content: [{ props: { label: "Ada", userId: "u" }, type: "mention" }],
  id: "a",
  props: {},
  type: "callout",
});
const paragraph = { id: "b", type: "paragraph" as const };
const move = { afterId: null, id: "b", parentId: "a", type: "move" as const };
test("a failed batch leaves the input intact", () => {
  const input = [block, paragraph];
  expect(() =>
    applyOperations(handbook, input, [
      move,
      { ...move, id: "a", parentId: "b" },
    ]),
  ).toThrow(/Operation 1/);
  expect(input[0]).not.toHaveProperty("children");
  const [result] = applyOperations(handbook, input, [move]);
  expect(result).toEqual({ ...block, children: [paragraph] });
  let id = 0;
  if (!result) throw new Error("missing callout");
  expect(duplicateBlock(result, () => String(++id))).toMatchObject({
    children: [{ id: "1" }],
    content: block.content,
    id: "2",
  });
});
test("the reader rejects omitted types, extra properties, unknown marks and duplicate identities", () => {
  expect(() => readBlock(comments, block)).toThrow(/Unsupported/);
  expect(() =>
    readBlock(handbook, { ...block, props: { extra: true } }),
  ).toThrow();
  expect(() =>
    readBlock(handbook, {
      ...block,
      content: [{ styles: { italic: true }, text: "Hello", type: "text" }],
    }),
  ).toThrow();
  expect(() => applyOperations(handbook, [block, block], [])).toThrow(
    /Duplicate/,
  );
});
