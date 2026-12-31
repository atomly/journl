import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("a callout from the / menu holds text and is saved", async ({ page }) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  await editor.click();
  await page.keyboard.type("/callout");
  await page.getByRole("option", { exact: true, name: "Callout" }).click();
  const callout = editor.locator('[data-better-editor-body="callout"]');
  await expect(callout).toHaveAttribute("data-placeholder", "Callout");
  await page.keyboard.type("Mind the step");
  await page.keyboard.press("Enter");
  await expect(editor.locator('[data-block-type="paragraph"]')).toHaveCount(1);
  await page.keyboard.type("After it");
  await expect(callout).toHaveText("Mind the step");
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  await page.reload();
  await expect(callout).toHaveText("Mind the step");
  await expect(editor.getByText("After it")).toBeVisible();
});
