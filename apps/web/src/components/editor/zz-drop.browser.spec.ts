import { tableRow } from "@acme/document/fixtures";
import type { Locator } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  block,
  documentOf,
  openNote,
  saveBlocks,
  savedBlocks,
  writeToDocument,
} from "~/testing/browser/document-writer";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";
import {
  addBlockButton,
  blockHandle,
  dropLines,
  expectOutline,
  lines,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });
test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "phone-pill.browser.spec.ts covers a phone");
});

async function boxOf(element: Locator) {
  const box = await element.boundingBox();
  if (!box) throw new Error("It is not on screen");
  return { ...box, bottom: box.y + box.height, right: box.x + box.width };
}

/** Wait until the handle is as tall as this, from one line or box to another. */
async function expectHandleAlong(first: Locator, last = first, room = 3) {
  const handle = blockHandle(first.page());
  await expect
    .poll(async () => {
      const [grip, start, end] = await Promise.all(
        [handle, first, last].map(boxOf),
      );
      return Math.max(
        Math.abs((grip?.y ?? 0) - (start?.y ?? 0)),
        Math.abs((grip?.bottom ?? 0) - (end?.bottom ?? 0)),
      );
    })
    // A line has some room above and below its text.
    .toBeLessThanOrEqual(room + 0.5);
}

test("old test, seen while the page moves: the middle of a long block drags it and opens its menu", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", "A long line. ".repeat(400)),
    block("paragraph", "Below"),
  ]);
  const long = lines(editor).first();
  const handle = blockHandle(page);
  await long.hover({ position: { x: 40, y: 10 } });
  await expectHandleAlong(long);
  // Its start is no longer on the screen.
  await page.mouse.wheel(0, 500);
  await expect.poll(async () => (await boxOf(long)).y).toBeLessThan(0);
  const view = page.viewportSize();
  if (!view) throw new Error("No window");
  const { x, width } = await boxOf(handle);
  const [middle, y] = [x + width / 2, view.height / 2];
  // Its dots are in the middle of it, or as close as the screen allows.
  await page.mouse.move(middle, y);
  await expect(handle.locator("svg")).toBeInViewport({ ratio: 1 });
  await page.mouse.click(middle, y);
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  // The menu opens beside the mouse.
  await expect
    .poll(async () => {
      const { bottom, y: top } = await boxOf(menu);
      return Math.max(top - y, y - bottom, 0);
    })
    .toBeLessThan(40);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await page.mouse.move(middle, y);
  await page.mouse.down();
  const below = lines(editor).last();
  await page.mouse.move(middle + 10, y + 10, { steps: 4 });
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  // The page scrolls while the mouse rests near its edge.
  await page.mouse.move(middle + 40, view.height - 8, { steps: 4 });
  await expect.poll(async () => (await boxOf(below)).bottom, { intervals: [1] }).toBeLessThan(700);
  // It goes on for as long as there is something below.
  await expect
    .poll(async () => {
      const end = await boxOf(below);
      await page.mouse.move(end.x + 40, end.bottom - 3);
      return (await dropLines(page)).length;
    })
    .toBe(1);
  await page.waitForTimeout(500);
  await page.mouse.up();
  await expect(lines(editor).first()).toHaveText("Below");
});

