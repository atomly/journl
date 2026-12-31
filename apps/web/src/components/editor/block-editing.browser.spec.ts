import { browserFixture } from "~/testing/browser/data";
import {
  applyEditorLink,
  createPageFromSidebar,
  expect,
  insertTableOnNewPage,
  selectEditorText,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";
import {
  blockAction,
  blockHandle,
  closeBlockActions,
  colorOf,
  expectBarOpen,
  expectHandleBeside,
  lines,
  pageEditor,
  saveStatus,
  tableScroller,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });
test.beforeEach(async ({ page }) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  await expect(pageEditor(page)).toBeVisible();
});

test("select-all text keeps formatting controls available and saves their changes", async ({
  page,
}) => {
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["First paragraph", "Second paragraph"]);
  const plain = await colorOf(lines(editor).first());
  await selectEditorText(editor);
  const colors = page.getByRole("button", { exact: true, name: "Colors" });
  await expect(colors).toBeEnabled();
  // The innermost element around the words has their color.
  const expectColored = async () => {
    for (const text of ["First paragraph", "Second paragraph"])
      await expect
        .poll(() => colorOf(editor.getByText(text, { exact: true })))
        .not.toBe(plain);
  };
  await colors.click();
  await page.getByRole("button", { exact: true, name: "Text purple" }).click();
  await expectColored();
  await selectEditorText(editor);
  await page.getByRole("button", { exact: true, name: "Bold" }).click();
  await expect(editor.locator("strong")).toHaveText([
    "First paragraph",
    "Second paragraph",
  ]);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(editor.locator("strong")).toHaveText([
    "First paragraph",
    "Second paragraph",
  ]);
  await expectColored();
});

test("tables are discoverable and row/column edits save on the actual route", async ({
  isMobile,
  page,
}) => {
  const editor = pageEditor(page);
  await insertTableOnNewPage(editor);
  const table = editor.locator("table");
  await expect(table.locator("tr")).toHaveCount(3);
  await expect(table.locator("tr").first().locator("td")).toHaveCount(3);
  const change = async (axis: string, name: string) => {
    await table.locator("td").first().hover();
    await expectHandleBeside(table);
    await blockHandle(page).click();
    // The bar of a phone has one list with everything for the table.
    if (isMobile) {
      await expectBarOpen(page);
      await blockAction(page, "Table").click();
    } else await blockAction(page, axis).hover();
    await blockAction(page, name).click();
    await closeBlockActions(page);
  };
  await change("Rows", "Insert row below");
  await expect(table.locator("tr")).toHaveCount(4);
  await change("Columns", "Insert column right");
  await expect(table.locator("tr").first().locator("td")).toHaveCount(4);
  const wrapper = await tableScroller(table);
  await wrapper.evaluate(async (element) => {
    element.scrollLeft = element.scrollWidth;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  const last = table.locator("td").last();
  await last.hover({ position: { x: 2, y: 2 } });
  await last.hover();
  const rowHandle = page.getByRole("button", {
    exact: true,
    name: "Row actions",
  });
  const columnRail = page.getByRole("button", {
    exact: true,
    name: "Add column",
  });
  await expect(rowHandle).toBeVisible();
  await expect(columnRail).toBeVisible();
  await expect
    .poll(async () => {
      const row = await rowHandle.boundingBox();
      const rail = await columnRail.boundingBox();
      return row && rail
        ? row.x - rail.x - rail.width
        : Number.NEGATIVE_INFINITY;
    })
    .toBeGreaterThanOrEqual(1);
  await rowHandle.click();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Insert row below" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(table.locator("tr")).toHaveCount(4);
  await expect(table.locator("tr").first().locator("td")).toHaveCount(4);
});

test("a plain link exposes consistent display choices and converts to a card", async ({
  page,
}) => {
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["Example link"]);
  await selectEditorText(editor);
  await applyEditorLink(page, "https://example.com");
  await expect(
    editor.getByRole("link", { name: "Example link" }),
  ).toBeVisible();
  await page.getByRole("button", { exact: true, name: "Display as" }).click();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Mention" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Embedded content" }),
  ).toBeHidden();
  await page.getByRole("menuitem", { exact: true, name: "Card" }).click();
  await expect(
    editor.getByRole("article", { name: /reference card$/ }),
  ).toBeVisible();
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(
    editor.getByRole("article", { name: /reference card$/ }),
  ).toBeVisible();
});
