import { expect, test } from "vitest";
import { mention, pointsTo, words } from "~/testing/browser/document-writer";
import { blockText } from "./note-text";

const names = new Map([["lisbon", "Lisbon"]]);
const line = (...content: unknown[]) =>
  blockText({ content, type: "paragraph" }, names);

test("a line reads like the page, with the names of its mentions", () => {
  expect(
    line(
      words("The museum is close to "),
      mention({ documentId: "lisbon" }),
      words(". Un"),
      words("believ", { bold: true }),
      words("able."),
    ),
  ).toBe("The museum is close to Lisbon. Unbelievable.");
});

test("a mention with its own words keeps them", () => {
  const props = { ...pointsTo({ documentId: "lisbon" }), label: "the city" };
  expect(line({ props, type: "contentReference" })).toBe("the city");
});

test("a card has the title of its note, and not the words it was made with", () => {
  const props = { ...pointsTo({ documentId: "lisbon" }), label: "the city" };
  expect(blockText({ props, type: "referenceCard" }, names)).toBe("Lisbon");
});

test("a note without a known name is a referenced note", () => {
  expect(line(words("See "), mention({ documentId: "private" }))).toBe(
    "See Referenced note",
  );
});

test("a website has its short name", () => {
  expect(
    line(mention({ url: "https://github.com/atomly/journl/pull/1" })),
  ).toBe("atomly/journl #1");
  expect(line(mention({ url: "https://example.com/a/b" }))).toBe("example.com");
});

test("the cells of a table stay apart", () => {
  const cell = (text: string) => ({
    content: [words(text)],
    type: "tableCell",
  });
  expect(
    blockText(
      {
        content: {
          rows: [{ cells: [cell("One"), cell("Two")] }],
          type: "tableContent",
        },
        type: "table",
      },
      names,
    ),
  ).toBe("One Two");
});
