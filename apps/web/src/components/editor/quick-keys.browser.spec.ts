import type { Page } from "@playwright/test";
import { openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { InputMethod } from "~/testing/browser/input-method";
import { lines, saveStatus, settle } from "~/testing/browser/writing";

/** Open an empty note and wait until the editor is done with the click. */
async function openEmptyNote(page: Page) {
  const editor = await openNote(page, []);
  await editor.click();
  // ProseMirror puts its cursor in the page a moment after it gets the focus.
  await settle(page);
  return editor;
}

// Without a pause, the browser handles the next key before it tells the editor
// that the cursor moved.
test("keys that follow each other at once work from the new cursor", async ({
  page,
}) => {
  const editor = await openEmptyNote(page);
  await page.keyboard.type("Outer");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Inner");
  await expect(lines(editor)).toHaveText(["Outer", "Inner"]);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Below");
  await expect(lines(editor)).toHaveText(["Outer", "Below", "Inner"]);
});

test("an input method writes in the place where the cursor moved to", async ({
  browserName,
  page,
}) => {
  test.skip(
    browserName !== "chromium",
    "Only Chromium can act as an input method in a test",
  );
  const editor = await openEmptyNote(page);
  await page.keyboard.type("Outer");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Inner");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("End");
  const input = await InputMethod.open(page);
  // Japanese, and then a dead key: ´ and e.
  await input.compose("に");
  await input.compose("にほ");
  await input.compose("にほん");
  await input.accept("日本");
  await input.compose("´");
  await input.accept("é");
  await expect(lines(editor)).toHaveText(["Outer日本é", "Inner"]);
  await expect(saveStatus(page)).toContainText("Saved");
});
