import { block, openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  expectSelected,
  lines,
  placeCaret,
  selectLines,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

test("selected text can be quoted to the assistant, with a comment", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "The assistant is next to the note on a desktop only",
  );
  const editor = await openNote(page, [
    block("paragraph", "First thought"),
    block("paragraph", "Second thought"),
  ]);
  const quote = page.getByRole("button", {
    exact: true,
    name: "Quote to assistant",
  });
  const dialog = page.getByRole("dialog", {
    exact: true,
    name: "Quote selection",
  });
  const comment = dialog.getByRole("textbox", { name: "Comment (optional)" });
  const composer = page
    .getByRole("form", { name: "Chat composer" })
    .getByRole("textbox", { name: "Message" })
    .filter({ visible: true });
  if (!(await composer.isVisible()))
    await page
      .getByRole("button", { exact: true, name: "Toggle Chat Sidebar" })
      .click();
  await composer.fill("Look at this:");
  await editor.click();
  await expect(quote).toHaveCount(0);

  // Escape puts the button away. Selecting the same text brings it back.
  await selectLines(lines(editor).first());
  await expect(quote).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(quote).toHaveCount(0);
  await expect(editor).toBeFocused();
  await selectLines(lines(editor).first());
  await quote.click();
  await expect(dialog).toContainText("First thought");
  await expect(comment).toBeFocused();

  // Neither Cancel, Escape nor a click elsewhere quotes anything.
  await page.keyboard.type("Never mind");
  await dialog.getByRole("button", { exact: true, name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(editor).toBeFocused();
  await expectSelected(page, "First thought");
  await quote.click();
  await expect(comment).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await quote.click();
  await lines(editor).last().click();
  await expect(dialog).toHaveCount(0);
  await expect(quote).toHaveCount(0);
  await expect(composer).toHaveValue("Look at this:");

  // A quote goes below what is already in the message.
  await selectLines(lines(editor).first(), lines(editor).last());
  await quote.click();
  await page.keyboard.type("Is this right?");
  await dialog.getByRole("button", { exact: true, name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(quote).toHaveCount(0);
  await expect(composer).toHaveValue(
    "Look at this:\n> First thought\nSecond thought\nIs this right?",
  );
  await expect(composer).toBeFocused();
  await placeCaret(lines(editor).last());
  await expect(quote).toHaveCount(0);
  await expect(editor).toHaveText("First thoughtSecond thought");
});

for (const way of ["Escape", "Cancel"])
  test(`letters typed right after ${way} in “Quote to assistant” go into the note`, async ({
    page,
  }, info) => {
    test.skip(
      info.project.name !== "desktop-chromium",
      "The assistant is next to the note on a desktop only",
    );
    const editor = await openNote(page, [block("paragraph", "First thought")]);
    await selectLines(lines(editor).first());
    await page.getByRole("button", { name: "Quote to assistant" }).click();
    const dialog = page.getByRole("dialog", { name: "Quote selection" });
    await page.keyboard.type("Never mind");
    await expect(dialog.getByRole("textbox")).toHaveValue("Never mind");
    if (way === "Escape") await page.keyboard.press("Escape");
    else await dialog.getByRole("button", { name: "Cancel" }).click();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type("!");
    await expect(editor).toHaveText("First thought!");
  });
