import { documentRows } from "@acme/document";
import { parityBlocks } from "@acme/document/fixtures";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import { savedIds } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  blockAction,
  blockHandle,
  closeBlockActions,
  expectHandleBeside,
  expectOutline,
  lines,
  outline,
  pageEditor,
  placeCaret,
  saveStatus,
} from "~/testing/browser/writing";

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

test("split, duplicate, nest, undo and reload preserve committed block identities", async ({
  page,
}, info) => {
  const marker = `Split writing persisted ${info.project.name}`;
  await page.goto(`${home}/pages/${fixtureId(982)}`);
  const editor = pageEditor(page);
  const heading = lines(editor).first();
  await expect(heading).toBeVisible();
  const before = await outline(editor);
  const oldIds = await savedIds(page);
  await placeCaret(heading);
  await page.keyboard.press("Enter");
  await page.keyboard.insertText(marker);
  const written = lines(editor).filter({ hasText: marker });
  await written.hover();
  await expectHandleBeside(written);
  await blockHandle(page).click();
  await blockAction(page, "Duplicate block").click();
  await closeBlockActions(page);
  await expect(written).toHaveCount(2);
  // The bar of a phone takes the place of the keyboard, until the next tap.
  if (info.project.name === "mobile-webkit") await placeCaret(written.last());
  await page.keyboard.press("Tab");
  // The copy goes inside the line that it was copied from.
  const nested = [marker, `  ${marker}`];
  const added = async () => (await outline(editor)).slice(1, 3);
  await expect.poll(added).toEqual(nested);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(added).toEqual([marker, marker]);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(added).toEqual(nested);
  await expect(saveStatus(page)).toContainText("Saved");
  await expect
    .poll(async () => (await savedIds(page)).length)
    .toBe(oldIds.length + 2);
  // Both lines are new. Links to the old blocks still work.
  const ids = await savedIds(page);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.filter((_, index) => index !== 1 && index !== 2)).toEqual(oldIds);
  await expect(editor).toContainText("Stored reference");
  const after = await outline(editor);
  expect(after.filter((_, index) => index !== 1 && index !== 2)).toEqual(
    before,
  );
  await page.reload();
  await expectOutline(editor, after);
  expect(await savedIds(page)).toEqual(ids);
});
