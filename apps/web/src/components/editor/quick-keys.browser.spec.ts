import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

async function openPage(page: Page) {
  await page.goto(`${home}/journal`);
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
  const input = await page.context().newCDPSession(page);
  const compose = async (text: string) => {
    await input.send("Input.dispatchKeyEvent", {
      key: "Process",
      type: "rawKeyDown",
      windowsVirtualKeyCode: 229,
    });
    await input.send("Input.imeSetComposition", {
      selectionEnd: text.length,
      selectionStart: text.length,
      text,
    });
  };
  // Japanese, and then a dead key: ´ and e.
  await compose("に");
  await compose("にほ");
  await compose("にほん");
  await input.send("Input.insertText", { text: "日本" });
  await compose("´");
  await input.send("Input.insertText", { text: "é" });
  const lines = editor.locator('[data-better-editor-body="paragraph"]');
  await expect(lines).toHaveText(["Outer日本é", "Inner"]);
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
});
