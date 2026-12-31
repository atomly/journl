import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";
import { saveStatus } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

/** Open an empty journal entry. Each test and browser needs its own date. */
async function openEntry(page: Page, date: string) {
  await page.goto(`${home}/journal/${date}`);
  const editor = journalEditor(page, date);
  await expect(editor).toBeEditable();
  await editor.click();
  return editor;
}

test("a toggle heading holds what is written under it and hides it", async ({
  page,
}, info) => {
  const desktop = info.project.name === "desktop-chromium";
  const year = 1950 + info.repeatEachIndex;
  const editor = await openEntry(page, `${year}-01-${desktop ? "02" : "03"}`);
  await page.keyboard.type("/toggle heading 2");
  await page.keyboard.press("Enter");
  await page.keyboard.type("First section");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Inside the first");
  // An empty line leaves the section, on phones too.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("##> Second section");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Inside the second");

  const first = editor.getByText("Inside the first");
  const second = editor.getByText("Inside the second");
  await editor
    .getByRole("button", { name: "Collapse content" })
    .first()
    .click();
  await expect(first).toBeHidden();
  await expect(second).toBeVisible();
  await editor.getByRole("button", { name: "Expand content" }).click();
  await expect(first).toBeVisible();

  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(first).toBeVisible();
  await editor
    .getByRole("button", { name: "Collapse content" })
    .first()
    .click();
  await expect(first).toBeHidden();
});
