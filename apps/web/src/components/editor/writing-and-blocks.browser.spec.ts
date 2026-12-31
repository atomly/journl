import type { Locator } from "@playwright/test";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import { savedBlocks, savedIds } from "~/testing/browser/document-writer";
import {
  expect,
  expectSaved,
  journalEditor,
  test,
} from "~/testing/browser/fixtures";
import {
  blockAction,
  blockHandle,
  closeBlockActions,
  expectHandleBeside,
  expectOutline,
  lines,
  outline,
  placeCaret,
  selectLines,
  settle,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

test("journal slash commands, checkboxes, and collapsible writing save with stable identities", async ({
  page,
}, info) => {
  const year = 2099 + info.repeatEachIndex;
  const day = info.project.name === "desktop-chromium" ? "22" : "23";
  const date = `${year}-11-${day}`;
  await page.goto(`${home}/journal/${date}`);
  const editor = journalEditor(page, date);
  const commands = page.getByRole("listbox", { name: "Block commands" });
  await expect(editor).toBeEditable();
  await editor.focus();
  await page.keyboard.type("/hea");
  await expect(commands).toBeVisible();
  await page.getByRole("button", { exact: true, name: "Search notes" }).focus();
  await expect(commands).toBeHidden();
  await editor.focus();
  await expect(editor).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(editor).toHaveText("/he");
  await expect(commands).toBeVisible();
  await page.keyboard.insertText("ading 4");
  await expect(editor).toHaveText("/heading 4");
  await expect(
    commands.getByRole("option", { exact: true, name: "Heading 4" }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.insertText(`Journal heading ${info.project.name}`);
  await expect(editor.locator("h4")).toContainText("Journal heading");
  await page.keyboard.press("Enter");
  // Below a heading comes ordinary text.
  await expect(editor.getByRole("heading")).toHaveCount(1);
  await expect(lines(editor)).toHaveCount(2);
  await page.keyboard.type("/checklist");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("A saved task");
  const checkbox = editor.getByRole("checkbox", {
    name: "Checklist item complete",
  });
  await checkbox.check();
  await expect(checkbox).toBeChecked();
  await editor.getByText("A saved task").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(editor.getByRole("checkbox")).toHaveCount(2);
  await page.keyboard.press("Enter");
  await page.keyboard.type("/toggle list");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Details");
  const toggles = editor.getByRole("button", { name: "Collapse content" });
  await expect(toggles).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(toggles).toHaveCount(2);
  await page.keyboard.press("Tab");
  await page.keyboard.type("Nested writing survives collapse");
  const child = editor.getByText("Nested writing survives collapse");
  await expect(child).toHaveCount(1);
  await expect
    .poll(async () => (await outline(editor)).at(-1))
    .toBe("  Nested writing survives collapse");
  await editor
    .getByRole("button", { exact: true, name: "Collapse content" })
    .first()
    .click();
  await expect(child).toBeHidden();
  await editor
    .getByRole("button", { exact: true, name: "Expand content" })
    .first()
    .click();
  await expect(child).toBeVisible();
  await expectSaved(page);
  const shown = await outline(editor);
  await expect
    .poll(async () => (await savedIds(page, date)).length)
    .toBe(shown.length);
  const ids = await savedIds(page, date);
  expect(new Set(ids).size).toBe(ids.length);
  await page.reload();
  await expect(
    editor.getByRole("checkbox", { name: "Checklist item complete" }),
  ).toBeChecked();
  await expectOutline(editor, shown);
  expect(await savedIds(page, date)).toEqual(ids);
});

test("page code indentation and table navigation edit bodies without moving blocks or references", async ({
  page,
}, info) => {
  const pageNumber = info.project.name === "desktop-chromium" ? 1000 : 1010;
  await page.goto(`${home}/pages/${fixtureId(pageNumber)}`);
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  const source = lines(editor).first();
  await selectLines(source);
  await page.getByRole("button", { name: "Block type" }).click();
  await page.getByRole("menuitemradio", { exact: true, name: "Code" }).click();
  const code = editor.locator("pre");
  await expect(code).toBeVisible();
  const language = editor.getByRole("combobox", {
    exact: true,
    name: "Code language",
  });
  await language.click();
  await page.getByRole("option", { exact: true, name: "typescript" }).click();
  await expect(language).toContainText("typescript");
  await code.click();
  await page.keyboard.press("Tab");
  const codeText = ` // code ${info.project.name}`;
  await page.keyboard.insertText(codeText);
  await page.keyboard.press("Enter");
  await expect(code).toContainText(codeText);
  expect(await code.textContent()).toContain("\t");
  const table = editor.locator("table");
  const cells = table.locator("td");
  await cells.first().click();
  await settle(page);
  await page.keyboard.press("Enter");
  // Enter keeps the caret in the original cell. Tab advances to its neighbor.
  await expect
    .poll(() =>
      cells
        .first()
        .evaluate((cell) =>
          cell.contains(window.getSelection()?.anchorNode ?? null),
        ),
    )
    .toBe(true);
  await page.keyboard.press("Tab");
  const cellText = ` table ${info.project.name}`;
  await page.keyboard.insertText(cellText);
  await expect(cells.nth(1)).toContainText(cellText);
  await expect(table.locator("tr")).toHaveCount(2);
  await expect(editor).toContainText("Stored reference");
  await expectSaved(page);
  await expect
    .poll(async () => JSON.stringify(await savedBlocks(page)))
    .toContain(cellText);
  // The heading became code and keeps its identity, like every other block.
  const ids = [1, 2, 3, 4].map((index) => fixtureId(pageNumber + index));
  expect(await savedIds(page)).toEqual(ids);
  await page.reload();
  await expect(editor.locator("pre")).toContainText(codeText);
  await expect(language).toContainText("typescript");
  await expect(editor.locator("td").nth(1)).toContainText(cellText);
  expect(await savedIds(page)).toEqual(ids);
  await expect(editor).toContainText("Stored reference");
});

test(
  "block menus move, copy, delete and undo the selected block while text formatting persists",
  { tag: "@computer" },
  async ({ isMobile, page }, info) => {
    const date = `2099-11-${info.project.name === "desktop-chromium" ? "24" : "25"}`;
    await page.goto(`${home}/journal/${date}`);
    const editor = journalEditor(page, date);
    await editor.pressSequentially("Move me");
    await editor.press("Enter");
    await page.keyboard.insertText("Keep me ");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.insertText("bold writing");
    await expect(editor.locator("strong")).toContainText("bold writing");
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    await settle(page);
    await page
      .getByRole("button", { exact: true, name: "Text alignment" })
      .click();
    await page.getByRole("menuitem", { exact: true, name: "Right" }).click();
    await expect(page.getByRole("menu")).toBeHidden();
    await page.keyboard.press("ArrowRight");
    const contextMenu = page.getByRole("menu", {
      exact: true,
      name: "Context block actions",
    });
    const [first, second] = ["Move me", "Keep me bold writing"];
    await expect.poll(async () => (await savedIds(page, date)).length).toBe(2);
    const [firstId, secondId] = await savedIds(page, date);
    // The bar of a phone takes the place of the keyboard, until the next tap.
    const writeAgain = async () => {
      if (isMobile) await placeCaret(lines(editor).first());
    };
    const change = async (line: Locator, name: string) => {
      await line.hover();
      await expectHandleBeside(line);
      await blockHandle(page).click();
      await blockAction(page, name).click();
      await closeBlockActions(page);
    };
    await change(lines(editor).last(), "Move block up");
    await expect(lines(editor)).toHaveText([second, first]);
    await expect.poll(() => savedIds(page, date)).toEqual([secondId, firstId]);
    await change(lines(editor).first(), "Duplicate block");
    await expect(lines(editor)).toHaveText([second, second, first]);
    await expect.poll(async () => (await savedIds(page, date)).length).toBe(3);
    const [originalId, copyId, lastId] = await savedIds(page, date);
    expect([originalId, lastId]).toEqual([secondId, firstId]);
    expect(new Set([originalId, copyId, lastId]).size).toBe(3);
    await writeAgain();
    await page.keyboard.press("Shift+F10");
    await expect(
      contextMenu.getByRole("menuitem", { exact: true, name: "Delete block" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(contextMenu).toBeHidden();
    await change(lines(editor).nth(1), "Delete block");
    await expect(lines(editor)).toHaveText([second, first]);
    await writeAgain();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(lines(editor)).toHaveText([second, second, first]);
    await expect
      .poll(() => savedIds(page, date))
      .toEqual([secondId, copyId, firstId]);
    await expectSaved(page);
    await page.reload();
    const copy = lines(editor).nth(1);
    await expect(copy.locator("strong")).toContainText("bold writing");
    await expect(copy).toHaveCSS("text-align", "right");
  },
);
