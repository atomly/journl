import { expect, test } from "vitest";
import { type DocumentBlock, testDocument } from "../testing/contract";
import { handbook } from "../testing/handbook";
import { interchange } from "./interchange";
import { readMarkdown } from "./markdown-read";

function read(text: string, definition: Parameters<typeof readMarkdown>[0]) {
  let id = 0;
  return readMarkdown(definition, text, () => `${++id}`);
}
const text = (value: string, styles = {}) => ({
  styles,
  text: value,
  type: "text" as const,
});
const cell = (...values: string[]) => ({
  content: values.map((value) => text(value)),
  type: "tableCell" as const,
});

test("our own Markdown makes the same blocks again", () => {
  const blocks: DocumentBlock[] = [
    { props: { level: 2 as const }, type: "heading" as const },
    { type: "paragraph" as const },
    { type: "quote" as const },
    { type: "callout" as const },
    { type: "bulletListItem" as const },
    { props: { checked: true }, type: "checkListItem" as const },
    { props: { checked: false }, type: "checkListItem" as const },
    { props: { start: 3 }, type: "numberedListItem" as const },
    { type: "numberedListItem" as const },
  ].map((block, index) => ({
    ...block,
    content: [text("Buy "), text("milk", { strike: true }), text(" [now] 1*2")],
    id: String(index),
  }));
  blocks.push(
    { id: "divider", type: "divider" },
    {
      content: "const a = `b`;\n```",
      id: "code",
      props: { language: "js" },
      type: "codeBlock",
    },
    {
      content: {
        headerRows: 1,
        rows: [
          { cells: [cell("What"), cell("How many")] },
          { cells: [cell("Milk | oat"), cell("One", "\n", "or two")] },
        ],
        type: "tableContent",
      },
      id: "table",
      type: "table",
    },
  );
  const { markdown } = interchange(testDocument);
  for (const compactLists of [true, false]) {
    const written = markdown(blocks, { compactLists });
    const again = read(written, testDocument);
    expect(again).toMatchObject(blocks.map(({ id: _, ...block }) => block));
    expect(markdown(again, { compactLists })).toBe(written);
  }
});

test("a ticked item keeps what is inside it", () => {
  expect(read("- [x] Shop\n  - [ ] Milk\n- Rest", testDocument)).toMatchObject([
    {
      children: [{ props: { checked: false }, type: "checkListItem" }],
      content: [{ text: "Shop" }],
      props: { checked: true },
      type: "checkListItem",
    },
    { content: [{ text: "Rest" }], type: "bulletListItem" },
  ]);
});

test("what no block reads stays as it was written", () => {
  const table = "| a | b |\n| - | - |\n| 1 | 2 |";
  const written = [
    "# Title",
    table,
    "- [x] Done",
    "~~Gone~~",
    "[1]: https://example.invalid",
    "<script>alert(1)</script>",
  ];
  expect(read(written.join("\n\n"), handbook)).toMatchObject(
    written.map((line) => ({
      content: line === "~~Gone~~" ? [{ text: line }] : line,
      type: "paragraph",
    })),
  );
});

test("a short row of a table gets the cells that it lacks", () => {
  expect(read("| a | b |\n| - | - |\n| 1 |", testDocument)).toMatchObject([
    { content: { rows: [{}, { cells: [cell("1"), { content: [] }] }] } },
  ]);
});
