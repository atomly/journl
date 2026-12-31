import type { Editor } from "@tiptap/core";
import { expect, test } from "vitest";
import { type Locator, userEvent } from "vitest/browser";
import { decodeBlocks } from "../serialization/tiptap";
import { parseBlock } from "../testing/contract";
import { block, click, linesOf, mountNote } from "../testing/note";
import { tableCells } from "../testing/table";

const expectLines = (note: Locator, lines: string[]) =>
  expect.poll(() => linesOf(note)).toEqual(lines);

/** Open what a note stores, as a reload does. */
async function reopen(editor: Editor) {
  const stored = decodeBlocks(editor.state.doc).map(parseBlock);
  return (await mountNote(stored, "Reopened")).note;
}

test.each([
  "paragraph",
  "heading",
  "quote",
  "callout",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
])(
  "line breaks stay while writing goes on, and are stored: %s",
  async (type) => {
    const { editor, note } = await mountNote([block(type, "")]);
    await click(note);
    await userEvent.keyboard("one{Shift>}{Enter}{/Shift}two");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}three");
    await expectLines(note, ["one\ntwo\nthree"]);
    await expectLines(await reopen(editor), ["one\ntwo\nthree"]);
  },
);

test("line breaks stay in a table cell, and are stored", async () => {
  const { editor, note } = await mountNote([
    block("table", {
      rows: [{ cells: tableCells("", "next") }],
      type: "tableContent",
    }),
  ]);
  await click(note.getByRole("cell").first(), { position: { x: 12, y: 12 } });
  await userEvent.keyboard("one{Enter}two");
  await expectLines(note, ["one\ntwo | next"]);
  await expectLines(await reopen(editor), ["one\ntwo | next"]);
});
