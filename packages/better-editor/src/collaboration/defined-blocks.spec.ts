import { expect, test } from "vitest";
import { handbook } from "../testing/handbook";
import { mergeBlocks } from "./merge-blocks";

test("equal insertions in independently edited blocks represent two occurrences", () => {
  const mention = { props: { label: "Ada", userId: "1" }, type: "mention" };
  const base = { id: "a", type: "paragraph" };
  const block = { ...base, content: [mention] };
  const { blocks } = mergeBlocks(
    { base: [base], incoming: [block], saved: [block] },
    { definition: handbook, mergedText: () => undefined },
  );
  expect(blocks[0]?.content).toEqual([mention, mention]);
});
