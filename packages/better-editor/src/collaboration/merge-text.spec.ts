import { expect, test } from "vitest";
import type { InlineContent, TableContent } from "../spec/reader";
import { tableCells } from "../testing/table";
import { addedInline, mergeInline, mergeTable, mergeText } from "./merge-text";

const text = (value: string, styles = {}) => ({
  styles,
  text: value,
  type: "text" as const,
});

test("additions on both sides stay, the saved one first", () => {
  expect(mergeInline("A cat", "A big cat", "A fat cat")).toEqual([
    text("A big fat cat"),
  ]);
});

test("short text stays once when both sides add more than it holds", () => {
  expect(
    mergeText(
      "buy milk",
      "On Monday, buy milk and bread",
      "Remember to buy milk for the cake",
    ),
  ).toBe("On Monday, Remember to buy milk and bread for the cake");
  // Letters that stayed apart from each other count too.
  expect(mergeText("ab", "xaybz", "12a34b56")).toBe("x12ay34bz56");
  // A letter was deleted on one side.
  expect(mergeText("abc", "123ab45", "abc67")).toBe("123ab4567");
});

test("a long text stays once when both sides add at its start and end", () => {
  const long = Array.from({ length: 1500 }, (_, i) => `word${i}`).join(" ");
  expect(mergeText(long, `A ${long} b`, `C ${long} d`)).toBe(`A C ${long} b d`);
});

test("a rewritten text does not reuse single letters of the old one", () => {
  expect(mergeText("cat", "a tiger", "cat!")).toBe("a tiger!");
  expect(mergeText("cat", "cat!", "a tiger")).toBe("!a tiger");
});

test("each side's deletions apply", () => {
  expect(mergeInline("one two three", "two three", "one two")).toEqual([
    text("two"),
  ]);
});

test("formatting on one side and typing on the other both apply", () => {
  const bold = [text("Hello", { bold: true }), text(" world")];
  expect(mergeInline("Hello world", bold, "Hello there world")).toEqual([
    text("Hello", { bold: true }),
    text(" there world"),
  ]);
});

test("links and citations stay whole", () => {
  const citation = {
    props: { label: "Note", page: 12, source: "book" },
    type: "citation",
  } as const;
  const base: InlineContent = [
    { content: [text("site")], href: "https://example.invalid", type: "link" },
    citation,
  ];
  const saved: InlineContent = [text("See "), ...base];
  const incoming: InlineContent = [...base, text(" here")];
  expect(mergeInline(base, saved, incoming)).toEqual([
    text("See "),
    { content: [text("site")], href: "https://example.invalid", type: "link" },
    citation,
    text(" here"),
  ]);
});

test("plain text, such as a title, merges the same way", () => {
  expect(mergeText("Trip notes", "Trip notes 2026", "Paris trip notes")).toBe(
    "Paris trip notes 2026",
  );
  expect(mergeText("Draft", "Plan", "Ideas")).toBe("PlanIdeas");
  expect(mergeText("Same", "Same", "Same")).toBe("Same");
});

test("only the added letters are left of a removed block", () => {
  expect(addedInline("old text", "old new text")).toEqual([text("new ")]);
  expect(addedInline("old text", "old")).toBeUndefined();
});

test("tables merge cell by cell, and follow rows that the other side added", () => {
  const table = (rows: string[][]): TableContent => ({
    rows: rows.map((cells) => ({ cells: tableCells(...cells) })),
    type: "tableContent",
  });
  const base = table([
    ["a", "b"],
    ["c", "d"],
  ]);
  expect(
    mergeTable(
      base,
      table([
        ["a!", "b"],
        ["c", "d"],
      ]),
      table([
        ["a?", "b"],
        ["c", "d."],
      ]),
    )?.rows.map((row) => row.cells.map((cell) => cell.content)),
  ).toEqual([
    [[text("a!?")], "b"],
    ["c", "d."],
  ]);
  expect(
    mergeTable(
      base,
      table([
        ["x", "y"],
        ["a", "b"],
        ["c", "d"],
      ]),
      table([
        ["a", "b"],
        ["c", "d!"],
      ]),
    )?.rows.map((row) => row.cells.map((cell) => cell.content)),
  ).toEqual([
    ["x", "y"],
    ["a", "b"],
    ["c", "d!"],
  ]);
});

test("different atom types never compare equal and equal occurrences stay separate", () => {
  const mention = { props: { ids: [1, 2], label: "Ada" }, type: "mention" };
  const citation = { ...mention, type: "citation" };
  expect(addedInline([mention], [citation])).toEqual([citation]);
  expect(
    addedInline(
      [mention],
      [{ props: { ids: [1, 2], label: "Ada" }, type: "mention" }],
    ),
  ).toBeUndefined();
  const reversed = { props: { ids: [2, 1], label: "Ada" }, type: "mention" };
  expect(addedInline([mention], [reversed])).toEqual([reversed]);
  expect(mergeInline([], [mention], [mention])).toEqual([mention, mention]);
});

test("typing and restyling an unstyled table row preserve both edits in either order", () => {
  const table = (
    cells: TableContent["rows"][number]["cells"],
  ): TableContent => ({
    rows: [{ cells }, { cells: tableCells("unchanged", "row") }],
    type: "tableContent",
  });
  const base = table(tableCells("one", "two"));
  const typed = table(tableCells("one!", "two"));
  const props = { backgroundColor: "blue" };
  const styled = table([
    { content: "one", props, type: "tableCell" },
    { content: "two", props, type: "tableCell" },
  ]);
  const expected = table([
    { content: [text("one!")], props, type: "tableCell" },
    { content: "two", props, type: "tableCell" },
  ]);
  expect(mergeTable(base, styled, typed)).toEqual(expected);
  expect(mergeTable(base, typed, styled)).toEqual(expected);

  const neighbor = { content: "two", props, type: "tableCell" } as const;
  const partial = table([{ content: "one", type: "tableCell" }, neighbor]);
  expect(mergeTable(base, typed, partial)).toEqual(
    table([{ content: "one!", type: "tableCell" }, neighbor]),
  );
});

test("typing keeps a concurrent style change in an already formatted cell", () => {
  const table = (content: string, backgroundColor: string): TableContent => ({
    rows: [
      { cells: [{ content, props: { backgroundColor }, type: "tableCell" }] },
    ],
    type: "tableContent",
  });
  const base = table("one", "blue");
  const styled = table("one", "green");
  const typed = table("one!", "blue");
  expect(mergeTable(base, styled, typed)?.rows[0]?.cells).toEqual([
    {
      content: [text("one!")],
      props: { backgroundColor: "green" },
      type: "tableCell",
    },
  ]);
});
