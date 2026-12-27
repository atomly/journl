import { browserFixture } from "~/testing/browser/data";
import { savedIds } from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  insertTableOnNewPage,
  observePageErrors,
  selectEditorText,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";
import {
  expectOutline,
  expectSelectedCells,
  lines,
  pageEditor,
  paste,
  saveStatus,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Model HTTP LAN origins without depending on the browser's secure loopback exception.
    Object.defineProperty(crypto, "randomUUID", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: undefined,
    });
    document.execCommand = (command) => {
      if (command !== "copy") return false;
      (window as Window & { copiedBlockUrl?: string }).copiedBlockUrl = (
        document.activeElement as HTMLTextAreaElement
      ).value;
      return true;
    };
  });
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
});

test("rich conversation HTML keeps sibling blocks and only authored list nesting", async ({
  page,
}) => {
  const editor = pageEditor(page);
  await editor.fill("");
  await paste(editor, {
    "text/html":
      "<div><h2>Recipe</h2><p>Duration</p><p>Servings</p><h3>Ingredients</h3><ul><li>First<ul><li>Nested</li></ul></li><li>Second</li></ul><p>Instructions</p></div>",
    "text/plain":
      "Recipe\nDuration\nServings\nIngredients\n- First\n  - Nested\n- Second\nInstructions",
  });
  const recipe = [
    "Recipe",
    "Duration",
    "Servings",
    "Ingredients",
    "• First",
    "  • Nested",
    "• Second",
    "Instructions",
  ];
  await expectOutline(editor, recipe);
  await expect(editor.getByRole("heading")).toHaveText([
    "Recipe",
    "Ingredients",
  ]);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, recipe);
});

test("HTTP editing and copy work, More actions has no formatting duplicates, and block choices scroll", async ({
  page,
}, info) => {
  const errors = await observePageErrors(page);
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["Alpha", "Beta"]);
  await expect(lines(editor)).toHaveText(["Alpha", "Beta"]);
  await selectEditorText(editor);
  await page.keyboard.press("Alt+F10");
  await expect(
    page.getByRole("button", { exact: true, name: "Copy block link" }),
  ).toHaveCount(0);
  await page.getByRole("button", { exact: true, name: "More actions" }).click();
  await page
    .getByRole("menuitem", { exact: true, name: "Copy block link" })
    .click();
  await expect.poll(async () => (await savedIds(page)).length).toBe(2);
  const [firstId] = await savedIds(page);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as Window & { copiedBlockUrl?: string }).copiedBlockUrl,
      ),
    )
    .toContain(`#block=${firstId}`);
  // The closing menu gives the focus back, along with the old selection.
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(editor).toBeFocused();
  await editor.press("ArrowRight");
  if (info.project.name === "desktop-chromium") {
    await page
      .getByRole("button", { exact: true, name: "Insert link" })
      .hover();
    await expect(
      page.getByRole("tooltip", {
        exact: true,
        name: "Insert link or reference",
      }),
    ).toBeVisible();
  }
  await page.getByRole("button", { exact: true, name: "More actions" }).click();
  for (const name of ["Turn into", "Indent", "Outdent", "Display as"])
    await expect(page.getByRole("menuitem", { exact: true, name })).toHaveCount(
      0,
    );
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Duplicate block" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+F10");
  await page.getByRole("button", { name: "Block type" }).click();
  // By name, because the menu from before can still be closing.
  const popup = page.getByRole("menu", { name: "Block type" });
  // The list is longer than the box it scrolls in.
  await expect
    .poll(async () => (await popup.boundingBox())?.height)
    .toBeLessThanOrEqual(420);
  const last = popup.getByRole("menuitemradio").last();
  await expect(last).not.toBeInViewport();
  await popup.hover();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});

test("table actions are grouped, hide empty conversion menus, and delete selected rows or the table", async ({
  page,
}) => {
  const editor = pageEditor(page);
  await insertTableOnNewPage(editor);
  const table = editor.locator("table");
  await table.locator("td").first().click();
  await page.keyboard.press("Alt+F10");
  await page.getByRole("button", { exact: true, name: "More actions" }).click();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Turn into" }),
  ).toHaveCount(0);
  for (const name of ["Rows", "Columns", "Cells", "Headers"])
    await expect(
      page.getByRole("menuitem", { exact: true, name }),
    ).toBeVisible();
  await page.getByRole("menuitem", { exact: true, name: "Rows" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("menuitem", { exact: true, name: "Select row" }).click();
  await expectSelectedCells(table, 3);
  await page.keyboard.press("Alt+F10");
  await page.getByRole("button", { exact: true, name: "More actions" }).click();
  await page
    .getByRole("menuitem", { exact: true, name: "Delete selected rows" })
    .click();
  await expect(table.locator("tr")).toHaveCount(2);
  await page.keyboard.press("Alt+F10");
  await page.getByRole("button", { exact: true, name: "More actions" }).click();
  await page
    .getByRole("menuitem", { exact: true, name: "Delete table" })
    .click();
  await expect(table).toHaveCount(0);
  await expect(lines(editor)).toHaveText([""]);
});
