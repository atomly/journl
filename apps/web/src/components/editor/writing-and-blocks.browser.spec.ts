import { block, openNote, savedIds } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  blockAction,
  blockHandle,
  closeBlockActions,
  colorOf,
  expectHandleBeside,
  expectOutline,
  lines,
  placeCaret,
  saveStatus,
  selectLines,
} from "~/testing/browser/writing";

test("the / menu adds a task, a toggle and a callout, which are there after a reload", async ({
  page,
}) => {
  const editor = await openNote(page, []);
  await editor.click();
  const add = async (name: string) => {
    await page.keyboard.type(`/${name}`);
    await page
      .getByRole("listbox", { name: "Block commands" })
      .getByRole("option", { exact: true, name })
      .click();
  };
  await add("Checklist");
  await page.keyboard.type("Buy milk");
  const task = editor.getByRole("checkbox");
  await task.check();
  await placeCaret(lines(editor).last());
  // Enter on an empty line ends a list, a section and a callout.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");

  await add("Toggle heading 2");
  await page.keyboard.type("Garden");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Water the basil");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");

  await add("Callout");
  await page.keyboard.type("Mind the step");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Goodbye");
  const callout = editor.getByText("Mind the step", { exact: true });
  await expect(callout).toBeVisible();
  const written = ["Buy milk", "Garden", "  Water the basil", "Goodbye"];
  await expectOutline(editor, written);

  const inside = editor.getByText("Water the basil");
  await editor.getByRole("button", { name: "Collapse content" }).click();
  await expect(inside).toBeHidden();
  await editor.getByRole("button", { name: "Expand content" }).click();
  await expect(inside).toBeVisible();

  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, written);
  await expect(callout).toBeVisible();
  await expect(task).toBeChecked();
  await expect(
    editor.getByRole("heading", { level: 2, name: "Garden" }),
  ).toBeVisible();
});

test("the menu of a block moves, copies and deletes it with its formatting", {
  tag: "@computer",
}, async ({ page }) => {
  const editor = await openNote(page, [
    block("paragraph", "First"),
    block("paragraph", "Second"),
  ]);
  const [firstId, secondId] = await savedIds(page);
  const line = lines(editor);
  const plain = await colorOf(line.first());
  await selectLines(line.first(), line.last());
  await page.getByRole("button", { exact: true, name: "Bold" }).click();
  await page.getByRole("button", { exact: true, name: "Colors" }).click();
  await page.getByRole("button", { exact: true, name: "Text purple" }).click();
  await expect(editor.locator("strong")).toHaveText(["First", "Second"]);
  await placeCaret(line.last());

  const choose = async (index: number, name: string) => {
    await line.nth(index).hover();
    await expectHandleBeside(line.nth(index));
    await blockHandle(page).click();
    await blockAction(page, name).click();
    await closeBlockActions(page);
  };
  await choose(1, "Move block up");
  await expect(line).toHaveText(["Second", "First"]);
  await choose(0, "Duplicate block");
  await expect(line).toHaveText(["Second", "Second", "First"]);
  await choose(2, "Delete block");
  await expect(line).toHaveText(["Second", "Second"]);
  await page.keyboard.press("ControlOrMeta+z");
  const kept = ["Second", "Second", "First"];
  await expect(line).toHaveText(kept);
  // Links to the blocks that were there still work.
  await expect
    .poll(() => savedIds(page))
    .toEqual([secondId, expect.any(String), firstId]);

  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(editor.locator("strong")).toHaveText(kept);
  // The innermost element around the words has their color.
  for (const words of await editor.getByText(/^(First|Second)$/).all())
    expect(await colorOf(words)).not.toBe(plain);
});

test("Shift+F10 opens the menu of the block with the cursor", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", "Buy soil"),
    block("paragraph", "Water the basil"),
  ]);
  await lines(editor).last().click();
  await page.keyboard.press("Shift+F10");
  await page
    .getByRole("menu", { exact: true, name: "Context block actions" })
    .getByRole("menuitem", { exact: true, name: "Delete block" })
    .click();
  await expect(lines(editor)).toHaveText(["Buy soil"]);
});
