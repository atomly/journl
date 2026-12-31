import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  insertTableOnNewPage,
  test,
} from "~/testing/browser/fixtures";
import {
  expectSelectedCells,
  lines,
  pageEditor,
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
