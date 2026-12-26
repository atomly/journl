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

test("an empty item of a checklist stays one, and text that looks like it stays text", () => {
  const blocks: DocumentBlock[] = [
    { content: [], id: "a", props: { checked: false }, type: "checkListItem" },
    { content: [], id: "b", props: { checked: true }, type: "checkListItem" },
    { content: [text("[x]")], id: "c", type: "bulletListItem" },
  ];
  const { markdown } = interchange(testDocument);
  for (const compactLists of [true, false])
    expect(
      read(markdown(blocks, { compactLists }), testDocument),
    ).toMatchObject(blocks.map(({ id: _, ...block }) => block));
  expect(read("- [X]\n  - Inside", testDocument)).toMatchObject([
    {
      children: [{ type: "bulletListItem" }],
      content: [],
      props: { checked: true },
    },
  ]);
});

test("numbers go on after an item with a checkbox", () => {
  const list = "3. Zero\n4. [x] Done\n5. Next\n6. Last";
  const blocks = read(list, testDocument);
  expect(blocks.map(({ props, type }) => [type, props])).toEqual([
    ["numberedListItem", { start: 3 }],
    ["checkListItem", { checked: true }],
    ["numberedListItem", { start: 5 }],
    ["numberedListItem", undefined],
  ]);
  expect(
    interchange(testDocument).markdown(blocks, { compactLists: true }),
  ).toContain("5. Next\n6. Last");
});

test("the columns of a table keep their alignment", () => {
  const [table] = read(
    "| a | b | c | d |\n| - | :- | :-: | -: |\n| 1 | 2 | 3 | 4 |",
    testDocument,
  );
  const props = [
    undefined,
    { textAlignment: "left" },
    { textAlignment: "center" },
    { textAlignment: "right" },
  ];
  const cells = props.map((props) => (props ? { props } : {}));
  expect(table).toMatchObject({ content: { rows: [{ cells }, { cells }] } });
});
