import type { Locator, Page } from "@playwright/test";
import { expect, test } from "~/testing/browser/fixtures";
import {
  addPages,
  addWorkspace,
  openNavigation,
  removeAddedWorkspaces,
} from "~/testing/browser/workspaces";
import { expectPanelOpen } from "~/testing/browser/writing";

const tree = (page: Page) =>
  page.locator("[data-shell-tree-root]").filter({ visible: true });
const search = (page: Page) => page.getByRole("combobox", { name: /^Move / });
const option = (page: Page, name: string | RegExp) =>
  page
    .getByRole("listbox", { name: "Places" })
    .getByRole("option", { exact: true, name });
/** The message on screen, without an older one that is still fading out. */
const toast = (page: Page) =>
  page.locator('[data-slot="toast"]:not([data-ending-style])');

async function openPicker(scope: Page | Locator, page: Page, name: string) {
  const actions = scope.getByRole("button", {
    exact: true,
    name: `Actions for ${name}`,
  });
  await actions.focus();
  await actions.press("Enter");
  await page.getByRole("menuitem", { name: "Move to…" }).click();
  await expectPanelOpen(page.getByRole("dialog", { name: /^Move / }));
}

async function expectInLaunch(page: Page) {
  await page.goto(`/w/${work}/pages`);
  await expect(
    page
      .getByRole("table", { name: "Pages" })
      .getByRole("row")
      .filter({ hasText: "Budget" }),
  ).toContainText("Launch");
}

let garden: string;
let work: string;

test.beforeEach(async ({ isMobile, page }) => {
  garden = (await addWorkspace(page, "Garden", "Sprout")).id;
  work = (await addWorkspace(page, "Work", "BriefcaseBusiness")).id;
  await addPages(page, garden, ["Seed list", ["Beds", ["Tulips"]], "Budget"]);
  await addPages(page, work, ["Brief", ["Plans", [["Launch", ["Date"]]]]]);
  await page.goto(`/w/${garden}/journal`);
  await openNavigation(page, isMobile);
  await expect(
    tree(page).getByRole("link", { exact: true, name: "Budget" }),
  ).toBeVisible();
});
test.afterEach(({ page }) => removeAddedWorkspaces(page));

test("one press moves a page into a folder, and Undo puts it back", async ({
  isMobile,
  page,
}) => {
  // The phone starts from the list of pages, the computer from the sidebar.
  if (isMobile) await page.goto(`/w/${garden}/pages`);
  const list = page.getByRole("table", { name: "Pages" });
  await openPicker(isMobile ? list : tree(page), page, "Budget");
  await expect(option(page, "Garden Here now")).toBeDisabled();
  await option(page, "Beds").click();
  await expect(toast(page)).toContainText("Moved to Beds");
  const budget = isMobile
    ? list.getByRole("row").filter({ hasText: "Budget" })
    : tree(page).getByRole("link", { exact: true, name: "Budget" });
  if (isMobile) await expect(budget).toContainText("Beds");
  else await expect(budget).toHaveCount(0);
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(budget).toBeVisible();
  await expect(budget).not.toContainText("Beds");
});

test("Enter picks what a search found after the arrow keys", async ({
  page,
}) => {
  await openPicker(tree(page), page, "Budget");
  await expect(option(page, "Beds")).toBeVisible();
  await search(page).press("Home");
  await search(page).press("ArrowDown");
  await expect(option(page, "Personal")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await search(page).fill("laun");
  await expect(option(page, "Plans / Launch")).toBeVisible();
  await search(page).press("Enter");
  await expect(toast(page)).toContainText("Moved to Work");
  await expectInLaunch(page);
});

test("Enter picks what a search found after the mouse", async ({ page }) => {
  await openPicker(tree(page), page, "Budget");
  await option(page, "Beds").hover();
  await option(page, "Personal").hover();
  await expect(option(page, "Personal")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await search(page).fill("laun");
  await expect(option(page, "Plans / Launch")).toBeVisible();
  await search(page).press("Enter");
  await expect(toast(page)).toContainText("Moved to Work");
  await expectInLaunch(page);
});
