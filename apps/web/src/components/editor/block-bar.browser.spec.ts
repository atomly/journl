import type { Locator, Page } from "@playwright/test";
import { block, openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  blockBar,
  blockHandle,
  expectBarOpen,
  expectHandleBeside,
  expectOutline,
  lines,
} from "~/testing/browser/writing";

test.beforeEach(({ isMobile }) => {
  test.skip(!isMobile, "A computer has a menu instead of the bar");
});

const action = (page: Page, name: string) =>
  blockBar(page).getByRole("button", { exact: true, name });

/** Tap a line, and then its handle. */
async function openBar(line: Locator) {
  const page = line.page();
  await line.tap();
  await expectHandleBeside(line);
  await blockHandle(page).tap();
  await expectBarOpen(page);
}

const note = () => [
  block("paragraph", "Tea"),
  block("paragraph", "Bread"),
  block("paragraph", "Jam"),
];

const actions = [
  { after: ["Bread", "Tea", "Jam"], name: "Move block up" },
  { after: ["Tea", "Jam", "Bread"], name: "Move block down" },
  { after: ["Tea", "  Bread", "Jam"], name: "Indent" },
  { after: ["Tea", "Bread", "Bread", "Jam"], name: "Duplicate block" },
];

for (const { after, name } of actions)
  test(`“${name}” in the bar changes the note, and Undo brings it back`, {
    tag: "@phone",
  }, async ({ page }) => {
    const editor = await openNote(page, note());
    await openBar(lines(editor).nth(1));
    await action(page, name).tap();
    await expectOutline(editor, after);
    await action(page, "Undo").tap();
    await expectOutline(editor, ["Tea", "Bread", "Jam"]);
    await expect(blockBar(page)).toBeVisible();
  });

test("“Outdent” works where a block is inside another one", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", "Tea", { children: [block("paragraph", "Milk")] }),
  ]);
  await openBar(lines(editor).nth(1));
  await expect(action(page, "Indent")).toBeDisabled();
  await action(page, "Outdent").tap();
  await expectOutline(editor, ["Tea", "Milk"]);
  await expect(action(page, "Outdent")).toBeDisabled();
  await action(page, "Undo").tap();
  await expectOutline(editor, ["Tea", "  Milk"]);
});

test("the bar stays open for three moves, and the keyboard stays closed", async ({
  page,
}) => {
  const editor = await openNote(page, [...note(), block("paragraph", "Honey")]);
  await openBar(lines(editor).first());
  await expect(action(page, "Move block up")).toBeDisabled();
  for (const order of [
    ["Bread", "Tea", "Jam", "Honey"],
    ["Bread", "Jam", "Tea", "Honey"],
    ["Bread", "Jam", "Honey", "Tea"],
  ]) {
    await action(page, "Move block down").tap();
    await expectOutline(editor, order);
    // The keyboard of a phone is open while the note has the focus.
    await expect(editor).not.toBeFocused();
  }
  await expect(action(page, "Move block down")).toBeDisabled();
  await expect(blockBar(page)).toBeVisible();
});

test("the block has a frame, and no tint while someone picks a color", async ({
  page,
}) => {
  const editor = await openNote(page, note());
  const box = editor.locator('[data-block-type="paragraph"]').nth(1);
  const frame = () =>
    box.evaluate((node) => getComputedStyle(node).outlineStyle);
  const tint = () =>
    box.evaluate((node) => getComputedStyle(node).backgroundImage);
  await openBar(lines(editor).nth(1));
  await expect.poll(frame).toBe("solid");
  await expect.poll(tint).not.toBe("none");
  await action(page, "Color").tap();
  await expect.poll(tint).toBe("none");
  expect(await frame()).toBe("solid");
  await page.keyboard.press("Escape");
  await expect.poll(frame).toBe("none");
});

test("“Delete” and “Copy link” close the bar", async ({ page }) => {
  const editor = await openNote(page, note());
  await openBar(lines(editor).nth(1));
  await action(page, "Copy block link").tap();
  await expect(blockBar(page)).toHaveCount(0);
  await expect(page.getByText("Link copied")).toBeVisible();
  await openBar(lines(editor).nth(1));
  await action(page, "Delete block").tap();
  await expect(blockBar(page)).toHaveCount(0);
  await expectOutline(editor, ["Tea", "Jam"]);
  await expect(editor).not.toBeFocused();
});
test("the last line of a long note is above the bar", async ({ page }) => {
  const editor = await openNote(
    page,
    Array.from({ length: 40 }, (_, index) =>
      block("paragraph", `Line ${index + 1}`),
    ),
  );
  const last = lines(editor).last();
  const gap = async () => {
    const line = await last.boundingBox();
    const top = await blockBar(page).boundingBox();
    return line && top ? top.y - (line.y + line.height) : -1;
  };
  await openBar(last);
  await expect.poll(gap).toBeGreaterThan(0);
  // This list is higher than the actions.
  await action(page, "Turn into").tap();
  await expect.poll(gap).toBeGreaterThan(0);
});

test("a tablet has the menu", async ({ page }) => {
  const editor = await openNote(page, note());
  await page.setViewportSize({ height: 1180, width: 820 });
  await page
    .getByRole("button", { exact: true, name: "Close assistant" })
    .tap();
  await expect(editor).toBeEditable();
  await lines(editor).nth(1).tap();
  await expectHandleBeside(lines(editor).nth(1));
  await blockHandle(page).tap();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(blockBar(page)).toHaveCount(0);
});
