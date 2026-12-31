import type { Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  documentOf,
  savedIds,
  writeToDocument,
} from "~/testing/browser/document-writer";
import {
  applyEditorLink,
  createPageFromSidebar,
  expect,
  insertTableOnNewPage,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";
import {
  caretLine,
  colorOf,
  expectOutline,
  expectSelected,
  expectSelectedCells,
  lines,
  pageEditor,
  saveStatus,
  settle,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });
test.beforeEach(({ page }) =>
  page.route(/document\.commit/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  }),
);
test.beforeEach(async ({ page }) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
});

async function focusMore(page: Page) {
  const more = page.getByRole("button", {
    exact: true,
    name: "More actions",
  });
  for (let i = 0; i < 20; i++) {
    if (await more.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("ArrowRight");
  }
  await expect(more).toBeFocused();
}
async function openMore(page: Page) {
  await expect(pageEditor(page)).toBeFocused();
  await page.keyboard.press("Alt+F10");
  await expect(
    page.getByRole("toolbar", { name: "Editor controls" }).locator(":focus"),
  ).toHaveCount(1);
  await focusMore(page);
  await page.keyboard.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean(document.activeElement?.closest('[role="menu"]')),
      ),
    )
    .toBe(true);
}
async function menuAction(page: Page, name: string) {
  const group = /header/.test(name)
    ? "Headers"
    : /column/.test(name)
      ? "Columns"
      : /row/.test(name)
        ? "Rows"
        : /cell/.test(name)
          ? "Cells"
          : undefined;
  if (group) {
    const trigger = page.getByRole("menuitem", { exact: true, name: group });
    await trigger.focus();
    await page.keyboard.press("ArrowRight");
  }
  const item = page.getByRole("menuitem", { exact: true, name });
  await expect(item).toBeVisible();
  await expect(item).toBeEnabled();
  await expect
    .poll(() =>
      item.evaluate((element) => {
        const menu = element.closest('[role="menu"]');
        return Boolean(menu?.contains(document.activeElement));
      }),
    )
    .toBe(true);
  for (let i = 0; i < 40; i++) {
    if (await item.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("ArrowDown");
  }
  await expect(item).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(item).toBeHidden();
  await expect(pageEditor(page)).toBeFocused();
}
async function escapeToEditor(page: Page) {
  const editor = pageEditor(page);
  // Escape dismisses the current popup layer, including a focused tooltip.
  for (let i = 0; i < 4; i++) {
    if (await editor.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Escape");
    try {
      await expect(editor).toBeFocused({ timeout: 700 });
      return;
    } catch {
      /* Dismiss the next layer. */
    }
  }
  await expect(editor).toBeFocused();
}
async function caretIn(editor: Locator, text: string) {
  await expect.poll(() => caretLine(editor)).toBe(text);
  await settle(editor.page());
}

test("keyboard users can reach controls, return to their selection, and leave editing", async ({
  page,
}) => {
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["Alpha", "Beta"]);
  const paragraphs = lines(editor);
  await paragraphs.first().click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await expectSelected(page, "Alpha");
  await page.keyboard.press("Alt+F10");
  await expect(
    page.getByRole("toolbar", { name: "Editor controls" }).locator(":focus"),
  ).toHaveCount(1);
  await focusMore(page);
  await page.keyboard.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean(document.activeElement?.closest('[role="menu"]')),
      ),
    )
    .toBe(true);
  await escapeToEditor(page);
  // The words are still selected, so a mark applies to them.
  await expectSelected(page, "Alpha");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(editor.locator("strong")).toHaveText("Alpha");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(editor.locator("strong")).toHaveCount(0);
  await page.keyboard.press("Control+m");
  await page.keyboard.press("Tab");
  await expect(editor).not.toBeFocused();
  await paragraphs.last().click();
  await caretIn(editor, "Beta");
  await page.keyboard.press("Control+m");
  await page.keyboard.press("Tab");
  await expectOutline(editor, ["Alpha", "  Beta"]);
  await page.keyboard.press("Shift+Tab");
  await expectOutline(editor, ["Alpha", "Beta"]);
});

test("context actions target the clicked block and tolerate its concurrent removal", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "The custom mouse context menu preserves native touch menus",
  );
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["Alpha", "Beta"]);
  const paragraphs = lines(editor);
  await paragraphs.first().click();
  await caretIn(editor, "Alpha");
  // Dispatching the context gesture alone retains the independently focused caret.
  await paragraphs
    .last()
    .dispatchEvent("contextmenu", { button: 2, clientX: 450, clientY: 330 });
  await menuAction(page, "Indent");
  await expectOutline(editor, ["Alpha", "  Beta"]);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("ArrowRight");
  await paragraphs.first().click();
  await caretIn(editor, "Alpha");
  await paragraphs
    .last()
    .dispatchEvent("contextmenu", { button: 2, clientX: 450, clientY: 330 });
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Indent" }),
  ).toBeVisible();
  // Somebody else removes the block that the open menu is for. Until the page
  // has saved that Beta stands beside Alpha again, the last block is Alpha.
  await expect(saveStatus(page)).toContainText("Saved");
  await writeToDocument(page.request, await documentOf(page), (blocks) => {
    const beta = blocks.at(-1);
    if (!beta) throw new Error("Missing last block");
    return [{ id: beta.id, type: "remove" }];
  });
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Indent" }),
  ).toBeHidden();
  await expect(paragraphs).toHaveText("Alpha");
});

test("table formatting, headers, movement and widths work through accessible controls", async ({
  page,
}) => {
  const editor = pageEditor(page);
  await insertTableOnNewPage(editor);
  const table = editor.locator("table");
  const rows = table.locator("tr");
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      await rows.nth(r).locator("td").nth(c).click();
      await page.keyboard.insertText(String.fromCharCode(65 + r * 3 + c));
    }
  const selected = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ];
  await rows.first().locator("td").first().click();
  await rows
    .nth(1)
    .locator("td")
    .nth(1)
    .click({ modifiers: ["Shift"] });
  await expectSelectedCells(table, 4);
  await page.keyboard.press("ControlOrMeta+b");
  for (const [r = 0, c = 0] of selected)
    await expect(
      rows.nth(r).locator("td").nth(c).locator("strong"),
    ).toHaveCount(1);
  const other = rows.first().locator("td").nth(2);
  const plain = await colorOf(other.getByText("C"));
  await page.getByRole("button", { exact: true, name: "Colors" }).click();
  await page.getByRole("button", { exact: true, name: "Text purple" }).click();
  await expect(editor).toBeFocused();
  for (const [r = 0, c = 0] of selected)
    await expect
      .poll(() =>
        colorOf(
          rows
            .nth(r)
            .locator("td")
            .nth(c)
            .getByText(String.fromCharCode(65 + r * 3 + c)),
        ),
      )
      .not.toBe(plain);
  for (const href of [
    "https://example.com/first",
    "https://example.com/relinked",
  ]) {
    await applyEditorLink(page, href);
    await expect(editor).toBeFocused();
    for (const [r = 0, c = 0] of selected)
      await expect(
        rows.nth(r).locator("td").nth(c).locator("a"),
      ).toHaveAttribute("href", href);
  }
  await expect(other.locator("a,strong")).toHaveCount(0);
  expect(await colorOf(other.getByText("C"))).toBe(plain);
  await rows.first().locator("td").first().click();
  await openMore(page);
  await menuAction(page, "Add header row");
  await expect(table.getByRole("columnheader")).toHaveCount(3);
  await openMore(page);
  await menuAction(page, "Add header column");
  await expect(table.getByRole("rowheader")).toHaveCount(2);
  const before = await rows.first().locator("td").first().boundingBox();
  if (!before) throw new Error("Missing first cell");
  await openMore(page);
  await menuAction(page, "Widen column");
  await expect
    .poll(
      async () =>
        (await rows.first().locator("td").first().boundingBox())?.width ?? 0,
    )
    .toBeGreaterThan(before.width + 10);
  await openMore(page);
  await menuAction(page, "Move row down");
  await expect(rows.nth(1)).toContainText("A");
  await rows.nth(1).locator("td").first().click();
  await caretIn(editor, "A");
  await openMore(page);
  await menuAction(page, "Move column right");
  await expect(rows.nth(1).locator("td").nth(1)).toContainText("A");
  await expect(saveStatus(page)).toContainText("Saved");
  const ids = await savedIds(page);
  await page.reload();
  await expect(table.getByRole("columnheader")).toHaveCount(3);
  await expect(table.getByRole("rowheader")).toHaveCount(2);
  await expect(rows.nth(1).locator("td").nth(1)).toContainText("A");
  expect(await savedIds(page)).toEqual(ids);
});
