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
const names = (page: Page) =>
  tree(page)
    .locator("[data-tree-row]")
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-tree-label")),
    );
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

/** A mouse that arrives moves more than once. */
async function point(page: Page, name: string) {
  await option(page, name).hover({ position: { x: 30, y: 10 } });
  await option(page, name).hover({ position: { x: 40, y: 12 } });
  await expect(option(page, name)).toHaveAttribute("aria-selected", "true");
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

test("one press moves into a folder here, and Undo puts it back", async ({
  page,
}, info) => {
  const url = page.url();
  await openPicker(tree(page), page, "Budget");
  await expect(option(page, "Garden Here now")).toBeDisabled();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("picker.png"),
  });
  await option(page, "Beds").click();
  await expect(search(page)).toHaveCount(0);
  await expect(toast(page)).toContainText("Moved to Beds");
  await expect.poll(() => names(page)).toEqual(["Seed list", "Beds"]);
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => names(page)).toEqual(["Seed list", "Beds", "Budget"]);
  expect(page.url()).toBe(url);
});

test("a search finds a folder in another workspace, by keyboard alone", async ({
  page,
}, info) => {
  const url = page.url();
  await openPicker(tree(page), page, "Budget");
  await search(page).fill("laun");
  await expect(option(page, "Plans / Launch")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("search.png"),
  });
  await search(page).press("Enter");
  await expect(toast(page)).toContainText("Moved to Work");
  await expect.poll(() => names(page)).toEqual(["Seed list", "Beds"]);
  // The screen stays, and offers the way there and back.
  expect(page.url()).toBe(url);
  await page.screenshot({ path: info.outputPath("toast.png") });
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => names(page)).toEqual(["Seed list", "Beds", "Budget"]);

  await openPicker(tree(page), page, "Budget");
  await search(page).fill("launch");
  await search(page).press("Enter");
  await toast(page).getByRole("button", { name: "Open" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${work}/pages/`));
  await expect(page.getByPlaceholder("New page")).toHaveValue("Budget");
});

for (const [name, mark] of Object.entries({
  "the arrow keys": (page: Page) => search(page).press("ArrowDown"),
  "the mouse": (page: Page) => point(page, "Personal"),
}))
  test(`Enter picks what a search found, not a row marked with ${name}`, async ({
    page,
  }) => {
    await openPicker(tree(page), page, "Budget");
    await mark(page);
    // It's the last of the rows that the search takes away.
    await expect(option(page, "Personal")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await search(page).fill("laun");
    await search(page).press("Enter");
    await expect(toast(page)).toContainText("Moved to Work");
    await expectInLaunch(page);
  });

test("the arrow keys go on when the list scrolls under the mouse", async ({
  page,
}) => {
  const beds = Array.from({ length: 24 }, (_, index) => `Row ${index + 10}`);
  await addPages(
    page,
    garden,
    beds.map((name): [string, string[]] => [name, ["Tulips"]]),
  );
  await page.goto(`/w/${garden}/pages`);
  await openPicker(page.getByRole("table", { name: "Pages" }), page, "Budget");
  await point(page, "Row 11");
  for (const name of beds.slice(2)) {
    await search(page).press("ArrowDown");
    await expect(option(page, name)).toHaveAttribute("aria-selected", "true");
    await expect(option(page, name)).toBeInViewport();
  }
});

test("Escape changes nothing, and a folder can't go into itself", async ({
  page,
}) => {
  await openPicker(tree(page), page, "Beds");
  await expect(option(page, "Garden Here now")).toBeVisible();
  await expect(option(page, "Work")).toBeVisible();
  await expect(option(page, "Beds")).toHaveCount(0);
  await search(page).press("Escape");
  await expect(search(page)).toHaveCount(0);
  await expect(
    tree(page).getByRole("button", { exact: true, name: "Actions for Beds" }),
  ).toBeFocused();
  await expect(toast(page)).toHaveCount(0);
  expect(await names(page)).toEqual(["Seed list", "Beds", "Budget"]);
});

test("the list of pages has the same panel", async ({ page }) => {
  await page.goto(`/w/${garden}/pages`);
  const list = page.getByRole("table", { name: "Pages" });
  const row = list.getByRole("row").filter({ hasText: "Seed list" });
  await openPicker(list, page, "Seed list");
  await option(page, "Beds").click();
  await expect(row).toContainText("Beds");
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(row).not.toContainText("Beds");
  await openPicker(list, page, "Seed list");
  await option(page, "Work").click();
  await expect(toast(page)).toContainText("Moved to Work");
  await expect(row).toHaveCount(0);
});
