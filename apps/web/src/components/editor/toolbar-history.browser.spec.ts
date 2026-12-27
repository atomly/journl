import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";
import { pageEditor } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

test("undo and redo appear when there is history and never close the phone keyboard", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "mobile-webkit",
    "Only phones show the toolbar without a selection",
  );
  await page.goto(`${home}/explore`);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  const undo = page.getByRole("button", { exact: true, name: "Undo" });
  const redo = page.getByRole("button", { exact: true, name: "Redo" });
  await editor.tap();
  await expect(page.getByRole("button", { name: "Bold" })).toBeVisible();
  await expect(undo).toHaveCount(0);
  await expect(redo).toHaveCount(0);

  await page.keyboard.insertText("Hello");
  await expect(undo).toBeEnabled();
  await expect(redo).toBeDisabled();
  await expect(redo).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  // The keyboard is open for as long as the text has the focus.
  const tap = async (button: typeof undo) => {
    const box = await button.boundingBox();
    if (!box) throw new Error("Missing toolbar button");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  };
  await tap(redo);
  await expect(editor).toBeFocused();
  await tap(undo);
  await expect(editor).not.toContainText("Hello");
  await expect(undo).toBeDisabled();
  await tap(undo);
  await expect(editor).toBeFocused();
  await tap(redo);
  await expect(editor).toContainText("Hello");
  await expect(editor).toBeFocused();
});
