import type { Locator, Page } from "@playwright/test";
import { block, openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  addBlockButton,
  blockHandle,
  dropLines,
  expectDropLine,
  expectNoDropLine,
  expectOutline,
  lines,
  selectLines,
} from "~/testing/browser/writing";

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "Only a mouse is in the margin");
});

const item = (text: string, ...children: ReturnType<typeof block>[]) =>
  block("bulletListItem", text, { children });

const nested = () => [
  item("a", item("b", item("c")), item("d", item("e")), item("f"), item("g")),
  block("paragraph", "After"),
];

type Name = "a" | "b" | "c" | "d" | "e" | "f" | "g";

async function boxOf(element: Locator) {
  const box = await element.boundingBox();
  if (!box) throw new Error("It is not on screen");
  return {
    ...box,
    bottom: box.y + box.height,
    middle: box.y + box.height / 2,
    right: box.x + box.width,
  };
}

/** The mouse, the lines of the note, and what the handle is beside. */
async function marginOf(page: Page, editor: Locator) {
  await expect(lines(editor).filter({ hasText: "After" })).toBeVisible();
  const rows = Object.fromEntries(
    await Promise.all(
      [..."abcdefg"].map(
        async (name) =>
          [
            name,
            await boxOf(lines(editor).filter({ hasText: name }).first()),
          ] as const,
      ),
    ),
  );
  const row = (name: Name) => {
    const box = rows[name];
    if (!box) throw new Error(`No line ${name}`);
    return box;
  };
  let mouse = { x: 0, y: 0 };
  const state = async () => {
    const handle = await blockHandle(page).boundingBox();
    const [block] = Object.entries(rows).find(
      ([, box]) =>
        handle &&
        Math.abs(box.y - handle.y) < 5 &&
        Math.abs(box.x - handle.x - handle.width - 6) < 2,
    ) ?? [undefined];
    const under = await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest("button")?.ariaLabel,
      mouse,
    );
    return { block, under };
  };
  return {
    row,
    /** Wait until the mouse is on this control of this block. */
    shows: (block: Name, under: "Add block" | "Block actions") =>
      expect.poll(state).toEqual({ block, under }),
    state,
    /** Go to the handle or the "+" that this line would have. */
    async to(part: "handle" | "plus" | "text", column: Name, level: Name) {
      const off = { handle: -12, plus: -31, text: 8 }[part];
      mouse = { x: row(column).x + off, y: row(level).middle };
      await page.mouse.move(mouse.x, mouse.y, { steps: 12 });
    },
  };
}

test("a handle stays under the mouse all the way down", async ({ page }) => {
  const margin = await marginOf(page, await openNote(page, nested()));
  await margin.to("text", "a", "a");
  for (const level of ["a", "b", "c", "d", "e", "f", "g"] as const) {
    await margin.to("handle", "a", level);
    await margin.shows("a", "Block actions");
  }
});

test("right goes to the block inside, and left to the one around it", async ({
  page,
}) => {
  const margin = await marginOf(page, await openNote(page, nested()));
  await margin.to("handle", "a", "b");
  await margin.shows("a", "Block actions");
  await margin.to("handle", "b", "b");
  await margin.shows("b", "Block actions");
  await margin.to("handle", "b", "c");
  await margin.shows("b", "Block actions");
  await margin.to("handle", "c", "c");
  await margin.shows("c", "Block actions");
  await margin.to("plus", "c", "c");
  await margin.shows("c", "Add block");
  await margin.to("plus", "b", "c");
  await margin.shows("b", "Add block");
  // Down along the "+", it stays with the nested ones.
  await margin.to("plus", "b", "d");
  await margin.shows("d", "Add block");
  await margin.to("plus", "b", "g");
  await margin.shows("g", "Add block");
  await margin.to("plus", "a", "g");
  await margin.shows("a", "Add block");
  // The third level again, and then a line that has only two.
  await margin.to("handle", "c", "c");
  await margin.to("handle", "c", "e");
  await margin.shows("e", "Block actions");
  await margin.to("handle", "c", "f");
  await expect.poll(async () => (await margin.state()).block).toBe("f");
});

test("the plus adds above in the upper half of the handle, and below everything in the lower half", async ({
  page,
}) => {
  const editor = await openNote(page, nested());
  const margin = await marginOf(page, editor);
  const plus = addBlockButton(page);
  await margin.to("text", "a", "a");
  await expect(plus).toHaveCSS("opacity", "0");
  await margin.to("plus", "a", "g");
  await margin.shows("a", "Add block");
  await expect(plus).toHaveCSS("opacity", "1");
  await expectDropLine(page);
  const [line] = await dropLines(page);
  expect(line?.y).toBeGreaterThan(margin.row("g").middle);
  await margin.to("plus", "a", "a");
  await expect
    .poll(async () => (await dropLines(page))[0]?.y)
    .toBeLessThan(margin.row("a").middle);
  const { x, middle } = margin.row("a");
  await page.mouse.click(x - 31, middle);
  await page.keyboard.press("Escape");
  await page.keyboard.insertText("New");
  await expect(lines(editor).first()).toHaveText("New");
  await expect(lines(editor).nth(1)).toHaveText("a");
  await expectNoDropLine(page);
});

test("the plus of an outer block adds after everything inside it, and so does the keyboard", async ({
  page,
}) => {
  const editor = await openNote(page, nested());
  const margin = await marginOf(page, editor);
  await margin.to("handle", "a", "a");
  await margin.to("plus", "a", "g");
  await margin.shows("a", "Add block");
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await page.keyboard.insertText("New");
  const names = ["a", "b", "c", "d", "e", "f", "g"];
  await expect(lines(editor)).toHaveText([...names, "New", "After"]);
  // From the keyboard, also with the mouse in the upper half.
  await margin.to("plus", "a", "a");
  await addBlockButton(page).press("Enter");
  await page.keyboard.press("Escape");
  await page.keyboard.insertText("Next");
  await expect(lines(editor)).toHaveText([...names, "Next", "New", "After"]);
});

test("one handle is for all selected blocks, also from a block inside one of them", async ({
  page,
}) => {
  const editor = await openNote(page, nested());
  const margin = await marginOf(page, editor);
  const line = (name: Name) => lines(editor).filter({ hasText: name }).first();
  await selectLines(line("b"), line("f"));
  for (const over of ["b", "c", "e", "f"] as const) {
    await margin.to("text", over, over);
    await expect
      .poll(async () => {
        const { bottom, y } = await boxOf(blockHandle(page));
        return Math.max(
          Math.abs(y - margin.row("b").y),
          Math.abs(bottom - margin.row("f").bottom),
        );
      }, over)
      .toBeLessThan(5);
  }
  await expect(addBlockButton(page)).toHaveCount(0);
  // Straight to the left of "c", which is inside the selected "b".
  await margin.to("text", "c", "c");
  await margin.to("handle", "b", "c");
  await expect(page.getByRole("tooltip")).toHaveText("Drag to move all");
  await page.mouse.down();
  const after = await boxOf(lines(editor).filter({ hasText: "After" }));
  await page.mouse.move(after.x + 20, after.bottom - 3, { steps: 8 });
  await expectDropLine(page);
  await page.mouse.up();
  await expectOutline(editor, [
    "• a",
    "  • g",
    "After",
    "• b",
    "  • c",
    "• d",
    "  • e",
    "• f",
  ]);
});
