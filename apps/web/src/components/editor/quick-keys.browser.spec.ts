import { openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { lines, settle } from "~/testing/browser/writing";

// Without a pause, the browser handles the next key before it tells the editor
// that the cursor moved.
test("keys that follow each other at once work from the new cursor", async ({
  page,
}) => {
  const editor = await openNote(page, []);
  await editor.click();
  // ProseMirror puts its cursor in the page a moment after it gets the focus.
  await settle(page);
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
