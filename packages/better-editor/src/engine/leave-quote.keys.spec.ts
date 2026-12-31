import { describe, expect, test } from "vitest";
import { type Locator, userEvent } from "vitest/browser";
import { block, click, linesOf, openNote, text } from "../testing/note";

const press = userEvent.keyboard;
const undo = "{ControlOrMeta>}z{/ControlOrMeta}";
/** The lines of a note, and what the empty one is. */
const expectNote = (note: Locator, lines: string[], type: string) =>
  expect
    .poll(() => ({
      lines: linesOf(note),
      type: Array.from(
        note.element().querySelectorAll("[data-better-editor-body]"),
      )
        .at(-2)
        ?.getAttribute("data-better-editor-body"),
    }))
    .toEqual({ lines, type });

// An empty quote and an empty list item have to do the same.
describe.each([
  { name: "a list item", type: "bulletListItem" },
  { name: "a quote", type: "quote" },
])("Enter in $name that is empty", ({ type }) => {
  test("makes it ordinary text", async () => {
    const note = await openNote([
      text("Above"),
      block(type, ""),
      text("Below"),
    ]);
    await click(note.getByText("Below"), { position: { x: 1, y: 12 } });
    await press("{ArrowUp}{Enter}");
    await expectNote(note, ["Above", "", "Below"], "paragraph");
    await press(undo);
    await expectNote(note, ["Above", "", "Below"], type);
    await press("{Enter}Text");
    await expectNote(note, ["Above", "Text", "Below"], "paragraph");
  });

  test.each([
    { outer: "callout", place: "a callout" },
    { outer: "bulletListItem", place: "a list" },
    { outer: "toggleListItem", place: "a toggle" },
  ])("moves it out of $place", async ({ outer }) => {
    const note = await openNote([
      text("Above"),
      block(outer, "Outer", { children: [text("Inside"), block(type, "")] }),
      text("Below"),
    ]);
    const lines = (line: string) => [
      "Above",
      "Outer",
      "  Inside",
      line,
      "Below",
    ];
    await click(note.getByText("Below"), { position: { x: 1, y: 12 } });
    await press("{ArrowUp}{Enter}");
    // It is outside, and still what it was.
    await expectNote(note, lines(""), type);
    await press(undo);
    await expectNote(note, lines("  "), type);
    await press("{Enter}");
    await expectNote(note, lines(""), type);
    // The second Enter makes it ordinary text.
    await press("{Enter}Text");
    await expectNote(note, lines("Text"), "paragraph");
  });
});
