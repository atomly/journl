import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("the table of contents follows the headings and leads to them", async ({
  page,
}) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  await editor.click();
  await page.keyboard.type("/contents");
  await page
    .getByRole("option", { exact: true, name: "Table of contents" })
    .click();
  const contents = editor.getByRole("navigation", {
    name: "Table of contents",
  });
  await expect(contents).toHaveText("Headings appear here.");
  await expect(editor.locator('[data-block-type="paragraph"]')).toHaveCount(1);
  // Enough text to push the headings off the screen.
  for (let line = 1; line <= 40; line++) {
    await page.keyboard.type(`Line ${line}`);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type("##> Rooms");
  await page.keyboard.press("Enter");
  const heading = editor.locator('[data-block-type="heading"]');
  await expect(heading.locator('[data-block-type="paragraph"]')).toHaveCount(1);
  await page.keyboard.type("### Kitchen");
  await expect(contents.getByRole("button")).toHaveText(["Rooms", "Kitchen"]);

  await editor
    .getByRole("button", { name: "Collapse content" })
    .first()
    .click();
  await expect(editor.locator("h3")).toBeHidden();
  await contents.scrollIntoViewIfNeeded();
  await expect(editor.locator("h2")).not.toBeInViewport();
  await contents.getByRole("button", { name: "Kitchen" }).click();
  await expect(editor.locator("h3")).toBeVisible();
  await expect(editor.locator("h3")).toBeInViewport();

  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  await page.reload();
  await expect(contents.getByRole("button")).toHaveText(["Rooms", "Kitchen"]);
});
