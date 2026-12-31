import { block, openNote, savedIds } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { expectOutline, saveStatus } from "~/testing/browser/writing";

test.use({ journalPagination: true });
test("typing in a note with only dividers starts a line below them, without a click", async ({
  page,
}) => {
  const editor = await openNote(page, [block("divider"), block("divider")]);
  const ids = await savedIds(page);
  await page.reload();
  await expect(editor).toBeEditable();
  await editor.focus();
  await page.keyboard.type("Typed");
  await expectOutline(editor, ["Typed"]);
  await expect(saveStatus(page)).toContainText("Saved");
  // The dividers stay, and the line is the last one.
  await expect
    .poll(async () => (await savedIds(page)).slice(0, 2))
    .toEqual(ids);
  await page.reload();
  await expectOutline(editor, ["Typed"]);
  await expect(editor.getByRole("separator")).toHaveCount(2);
});
