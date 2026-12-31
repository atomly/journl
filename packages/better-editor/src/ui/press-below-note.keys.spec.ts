import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import {
  block,
  click,
  linesOf,
  openNote,
  pageAround,
  text,
} from "../testing/note";

/** In the empty room of the page, below the note. */
const below = { position: { x: 100, y: 150 } };

test("a click below a note with only a divider starts a line there", async () => {
  const note = await openNote([block("divider")]);
  await click(pageAround(), below);
  await expect.element(note).toHaveFocus();
  await userEvent.keyboard("Next");
  await expect.poll(() => linesOf(note)).toEqual(["---", "Next"]);
});

test("a click below a note with text takes the focus and the selection away", async () => {
  const note = await openNote([text("Written")]);
  await userEvent.dblClick(note.getByText("Written"));
  await expect.poll(() => getSelection()?.toString()).toBe("Written");
  await click(pageAround(), below);
  await expect.element(note).not.toHaveFocus();
  expect(getSelection()?.toString()).toBe("");
});

test("a drag from below the note selects its blocks", async () => {
  const note = await openNote([text("First"), text("Second"), text("Third")]);
  await userEvent.dragAndDrop(pageAround(), note.getByText("Second"), {
    sourcePosition: below.position,
    steps: 8,
    targetPosition: { x: 20, y: 15 },
  });
  await userEvent.keyboard("{Backspace}");
  await expect.poll(() => linesOf(note)).toEqual(["First"]);
});
