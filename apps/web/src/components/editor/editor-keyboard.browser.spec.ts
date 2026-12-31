import type { Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { documentOf, writeToDocument } from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";
import {
  caretLine,
  expectOutline,
  expectSelected,
  lines,
  pageEditor,
  saveStatus,
  settle,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });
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

test("keyboard users can reach controls, return to their selection, and leave editing", {
  tag: "@computer",
}, async ({ page }) => {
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
