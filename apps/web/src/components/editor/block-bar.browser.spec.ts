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

test("the bar moves, indents, copies and deletes a block, and stays above the note", {
  tag: "@phone",
}, async ({ page }) => {
  const above = Array.from({ length: 30 }, (_, index) => `Line ${index + 1}`);
  const editor = await openNote(
    page,
    [...above, "Tea", "Bread", "Jam", "Honey"].map((text) =>
      block("paragraph", text),
    ),
  );
  /** The last lines, which are the ones that change. */
  const expectEnd = (...end: string[]) =>
    expectOutline(editor, [...above, ...end]);
  const last = lines(editor).last();
  const room = async () => {
    const line = await last.boundingBox();
    const bar = await blockBar(page).boundingBox();
    return line && bar ? bar.y - (line.y + line.height) : -1;
  };
  await openBar(last);
  await expect.poll(room).toBeGreaterThan(0);
  await expect(action(page, "Move block down")).toBeDisabled();
  for (const end of [
    ["Tea", "Bread", "Honey", "Jam"],
    ["Tea", "Honey", "Bread", "Jam"],
    ["Honey", "Tea", "Bread", "Jam"],
  ]) {
    await action(page, "Move block up").tap();
    await expectEnd(...end);
    // The keyboard of a phone is open while the note has the focus.
    await expect(editor).not.toBeFocused();
  }
  await action(page, "Move block down").tap();
  await expectEnd("Tea", "Honey", "Bread", "Jam");
  await action(page, "Indent").tap();
  await expectEnd("Tea", "  Honey", "Bread", "Jam");
  await action(page, "Undo").tap();
  await expectEnd("Tea", "Honey", "Bread", "Jam");
  await action(page, "Duplicate block").tap();
  await expectEnd("Tea", "Honey", "Honey", "Bread", "Jam");
  await action(page, "Undo").tap();
  await expectEnd("Tea", "Honey", "Bread", "Jam");

  // These two close it.
  await action(page, "Copy block link").tap();
  await expect(page.getByText("Link copied")).toBeVisible();
  await expect(blockBar(page)).toHaveCount(0);
  await openBar(editor.getByText("Honey"));
  await action(page, "Delete block").tap();
  await expect(blockBar(page)).toHaveCount(0);
  await expectEnd("Tea", "Bread", "Jam");
  await expect(editor).not.toBeFocused();

  // This list is higher than the actions.
  await openBar(last);
  await action(page, "Turn into").tap();
  await expect.poll(room).toBeGreaterThan(0);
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
