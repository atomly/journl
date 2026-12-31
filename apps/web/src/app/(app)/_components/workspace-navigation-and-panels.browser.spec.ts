import { createNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { pageEditor } from "~/testing/browser/writing";

test("closing the assistant keeps the question and the note", async ({
  isMobile,
  page,
}) => {
  const note = await createNote(page, "Seeds");
  await page.goto(note.url);
  const editor = pageEditor(page);
  await editor.fill("Basil");
  const open = page.getByRole("button", {
    exact: true,
    name: isMobile ? "Toggle Chat Drawer" : "Toggle Chat Sidebar",
  });
  if (isMobile) await open.click();
  const question = page
    .getByRole("textbox", { exact: true, name: "Message" })
    .filter({ visible: true });
  await question.fill("When do I sow this?");
  await page
    .getByRole("button", { exact: true, name: "Close assistant" })
    .click();
  await expect(open).toBeFocused();
  await expect(editor).toHaveText("Basil");
  await open.click();
  await expect(question).toHaveValue("When do I sow this?");
});
