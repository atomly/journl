import type { Locator, Page } from "@playwright/test";
import { expect, test } from "~/testing/browser/fixtures";
import {
  addPages,
  addWorkspace,
  removeAddedWorkspaces,
} from "~/testing/browser/workspaces";

// `tree-drag.stories.tsx` shows where the line is, and that no row moves.
// Folders open at once.
test.use({ contextOptions: { reducedMotion: "reduce" } });
test.afterEach(({ page }) => removeAddedWorkspaces(page));

const tree = (page: Page) =>
  page.getByRole("region", { name: "Page tree" }).filter({ visible: true });
/** A row of the page tree. The link of a folder is called "Open" and its name. */
const row = (page: Page, name: string) =>
  tree(page).getByRole("link", { exact: true, name });
const line = (page: Page) => page.locator('[data-slot="tree-drop-line"]');

/** The names of all rows, from top to bottom. A row has buttons too. */
const expectRows = (page: Page, names: string[]) =>
  expect(tree(page).locator("[data-tree-row]")).toHaveText(
    names.map((name) => new RegExp(name)),
  );

/** Hold one row over another: over its middle, or at its top edge. */
async function hold(source: Locator, target: Locator, at?: "top") {
  await source.hover();
  await source.page().mouse.down();
  await target.hover(at && { position: { x: 20, y: 2 } });
  await expect(line(source.page())).toBeVisible();
}

/** Let go, and wait until the server has moved it. */
async function drop(page: Page) {
  const saved = page.waitForResponse("**/api/trpc/**tree.moveItem**");
  await page.mouse.up();
  await saved;
  await expect(line(page)).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  const { id } = await addWorkspace(page, "Garden", "Sprout");
  await addPages(page, id, [
    ["Beds", ["Tomatoes", "Beans"]],
    "Seed list",
    ["Archive", ["Last year"]],
    "Budget",
  ]);
  await page.goto(`/w/${id}/pages`);
  await tree(page)
    .getByRole("button", { exact: true, name: "Expand Beds" })
    .click();
  await expect(row(page, "Beans")).toBeVisible();
});

test("a page moves into an open folder", { tag: "@computer" }, async ({
  page,
}) => {
  await hold(row(page, "Budget"), row(page, "Beans"), "top");
  await drop(page);
  const names = ["Beds", "Tomatoes", "Budget", "Beans", "Seed list", "Archive"];
  await expectRows(page, names);
  await page.reload();
  await expectRows(page, names);
});

test("the open page can move into a closed folder without opening it", {
  tag: "@computer",
}, async ({ page }) => {
  await row(page, "Seed list").click();
  await expect(page).toHaveURL(/\/pages\/[^/]+$/);
  await hold(row(page, "Seed list"), row(page, "Open Archive"));
  // The page asks again where it is, which opens its folders otherwise.
  const path = page.waitForResponse("**/api/trpc/**tree.getAncestorPath**");
  await drop(page);
  await path;
  await expect(row(page, "Seed list")).toBeHidden();
  await expect(
    tree(page).getByRole("button", { exact: true, name: "Expand Archive" }),
  ).toBeVisible();
});

test("the list on a folder's own page has the same line", {
  tag: "@computer",
}, async ({ page }) => {
  await row(page, "Open Beds").click();
  await expect(page).toHaveURL(/\/folders\/[^/]+$/);
  const list = page.getByRole("main").getByRole("link");
  await expect(list).toHaveText([/Tomatoes/, /Beans/]);
  await hold(list.last(), list.first(), "top");
  await drop(page);
  await expect(list).toHaveText([/Beans/, /Tomatoes/]);
});
