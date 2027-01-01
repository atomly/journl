import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { block, click, linesOf, openNote, pageAround } from "../testing/note";
import { tableCells } from "../testing/table";

const button = (name: string) =>
  page.getByRole("button", { exact: true, name });

const openTable = () =>
  openNote([
    block("table", {
      rows: [{ cells: tableCells("A", "B") }, { cells: tableCells("C", "D") }],
      type: "tableContent",
    }),
  ]);

for (const [name, written] of [
  ["Add row", "A | B | C | D | New | "],
  ["Add column", "A | B | New | C | D | "],
] as const)
  test(`"${name}" puts the cursor in the first new cell`, async () => {
    const note = await openTable();
    await note.getByText("D").hover();
    await click(button(name));
    await userEvent.keyboard("New");
    await expect.poll(() => linesOf(note)).toEqual([written]);
  });

for (const [handle, name, written] of [
  ["Row actions", "Insert row above", "A | B | New |  | C | D"],
  ["Row actions", "Insert row below", "A | B | C | D | New | "],
  ["Column actions", "Insert column left", "A | New | B | C |  | D"],
  ["Column actions", "Insert column right", "A | B | New | C | D | "],
] as const)
  test(`"${name}" puts the cursor in the first new cell`, async () => {
    const note = await openTable();
    await note.getByText("D").hover();
    await click(button(handle));
    await click(page.getByRole("menuitem", { name }));
    await userEvent.keyboard("New");
    await expect.poll(() => linesOf(note)).toEqual([written]);
  });

test("a drag that adds several rows puts the cursor in the first of them", async () => {
  const note = await openTable();
  await note.getByText("D").hover();
  await userEvent.dragAndDrop(button("Add row"), pageAround(), {
    steps: 8,
    targetPosition: { x: 100, y: 150 },
  });
  await userEvent.keyboard("New");
  await expect
    .poll(() => linesOf(note))
    .toEqual([expect.stringMatching(/^A \| B \| C \| D \| New \|( {2}\|)+ $/)]);
});
