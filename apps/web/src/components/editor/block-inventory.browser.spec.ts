import { documentRows } from "@acme/document";
import { parityBlocks } from "@acme/document/fixtures";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import { savedIds } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { pageEditor } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

test("the actual page route loads every inventory block without an editor opt-in", {
  tag: "@computer",
}, async ({ page }) => {
  await page.goto(`${home}/pages/${fixtureId(980)}`);
  const editor = pageEditor(page);
  await expect(editor).toHaveCount(1);
  await expect(editor).toBeVisible();
  await expect(editor).toContainText("Styled writing 世界");
  await expect(editor).toContainText("Numbered child");
  await expect(editor).toContainText("Merged heading");
  expect(await savedIds(page)).toEqual(
    documentRows(parityBlocks).blocks.map((block) => block.id),
  );
  await expect(editor.locator("table")).toHaveCount(2);
  await expect(editor.locator("figure img")).toHaveCount(1);
  await expect(editor.getByRole("article")).toHaveCount(2);
  await expect(editor.locator("section")).toHaveCount(1);
  await page.goto(`${home}/pages/${fixtureId(980)}`);
  await expect(editor).toHaveCount(1);
  await expect(editor).toContainText("Styled writing 世界");
});
