import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import {
  block,
  click,
  isTouch,
  linesOf,
  openNote,
  pageAround,
  text,
} from "../testing/note";

/** In the empty room of the page, below the note. */
const below = { position: { x: 100, y: 200 } };

test.each([
  { name: "right under it", y: 60 },
  { name: "further down", y: 200 },
])("a click below a lone divider starts a line there: $name", async ({ y }) => {
  const note = await openNote([block("divider")]);
  await click(pageAround(), { position: { x: 100, y } });
  await expect.element(note).toHaveFocus();
  await userEvent.keyboard("Next");
  await expect.poll(() => linesOf(note)).toEqual(["---", "Next"]);
});

test.each([
  { name: "right under it", y: 110 },
  { name: "further down", y: 200 },
])("a click below a last divider starts a line there: $name", async ({ y }) => {
  const note = await openNote([text("Written"), block("divider")]);
  await click(pageAround(), { position: { x: 100, y } });
  await expect.element(note).toHaveFocus();
  await userEvent.keyboard("Next");
  await expect.poll(() => linesOf(note)).toEqual(["Written", "---", "Next"]);
});

test("a click below a note with text takes the focus and the selection away", async () => {
  const note = await openNote([text("Written")]);
  await userEvent.dblClick(note.getByText("Written"));
  await expect.poll(() => getSelection()?.toString()).toBe("Written");
  await click(pageAround(), below);
  await expect.element(note).not.toHaveFocus();
  expect(getSelection()?.toString()).toBe("");
});

test.skipIf(isTouch).each([
  { last: text("Third"), name: "text" },
  { last: block("divider"), name: "a divider" },
])(
  "a drag from below a note that ends in $name selects its blocks",
  async ({ last }) => {
    const note = await openNote([text("First"), text("Second"), last]);
    await userEvent.dragAndDrop(pageAround(), note.getByText("Second"), {
      sourcePosition: below.position,
      steps: 8,
      targetPosition: { x: 20, y: 15 },
    });
    await userEvent.keyboard("{Backspace}");
    await expect.poll(() => linesOf(note)).toEqual(["First"]);
  },
);
