import type { Page } from "@playwright/test";
import { InputMethod } from "~/testing/browser/document-page";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";

async function openPage(page: Page) {
  await page.goto("/journal");
  await createPageFromSidebar(page);
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  await editor.click();
  return editor;
}

// Without a pause, the browser handles the next key before it tells the editor
// that the cursor moved.
test("keys that follow each other at once work from the new cursor", async ({
  page,
}) => {
  const editor = await openPage(page);
  await page.keyboard.type("Outer");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Inner");
  const lines = editor.locator('[data-better-editor-body="paragraph"]');
  await expect(lines).toHaveText(["Outer", "Inner"]);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Below");
  await expect(lines).toHaveText(["Outer", "Below", "Inner"]);
});

test("an input method writes in the place where the cursor moved to", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "Only Chromium can act as an input method in a test");
  const editor = await openPage(page);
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
  const lines = editor.locator('[data-better-editor-body="paragraph"]');
  await expect(lines).toHaveText(["Outer日本é", "Inner"]);
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
});
