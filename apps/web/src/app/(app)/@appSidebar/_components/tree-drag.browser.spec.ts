import type { Locator, Page } from "@playwright/test";
import { expect, test } from "~/testing/browser/fixtures";
import {
  addPages,
  addWorkspace,
  removeAddedWorkspaces,
} from "~/testing/browser/workspaces";

test.skip(({ isMobile }) => isMobile, "Dragging here uses a mouse");
test.afterEach(({ page }) => removeAddedWorkspaces(page));

const tree = (page: Page) => page.locator("[data-shell-tree-root]");
const line = (page: Page) => page.locator('[data-slot="tree-drop-line"]');
const row = (page: Page, name: string) =>
  tree(page).locator(`[data-tree-row][data-tree-label="${name}"]`);
const rows = (page: Page) =>
  tree(page)
    .locator("[data-tree-row]")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const { height, top } = element.getBoundingClientRect();
        return [element.getAttribute("data-tree-label"), top, height];
      }),
    );

async function box(target: Locator) {
  const bounds = await target.boundingBox();
  if (!bounds) throw new Error("Not on screen");
  return bounds;
}

/** Pick up a row. The pointer stays on it. */
async function pickUp(page: Page, name: string) {
  const { height, x, y } = await box(row(page, name));
  await page.mouse.move(x + 60, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + height / 2 + 6, { steps: 3 });
  await expect(page.locator('[data-slot="tree-drag-label"]')).toContainText(
    name,
  );
}

/** Point at a part of a row, from 0 for its top to 1 for its bottom. */
async function pointAt(page: Page, name: string, part: number) {
  const { height, x, y } = await box(row(page, name));
  await page.mouse.move(x + 60, y + height * part, { steps: 3 });
}

test.beforeEach(async ({ page }) => {
  const { id } = await addWorkspace(page, "Garden", "Sprout");
  await addPages(page, id, [
    ["Beds", ["Tomatoes", "Beans"]],
    "Seed list",
    "Watering",
    ["Archive", ["Last year"]],
    "Budget",
  ]);
  await page.goto(`/w/${id}/pages`);
  await tree(page)
    .getByRole("button", { exact: true, name: "Expand Beds" })
    .click();
  await expect(row(page, "Beans")).toBeVisible();
  // The folder opens with an animation, which starts in the redraw after its
  // rows are there.
  await expect(tree(page).locator("[data-starting-style]")).toHaveCount(0);
  await expect
    .poll(() =>
      tree(page).evaluate(
        (element) => element.getAnimations({ subtree: true }).length,
      ),
    )
    .toBe(0);
});

test("one line follows the pointer, and nothing else in the tree moves", async ({
  page,
}) => {
  const before = await rows(page);
  await pickUp(page, "Budget");
  const { x } = await box(tree(page));
  const top = (await box(row(page, "Beds"))).y;
  const bottom = (await box(row(page, "Archive"))).y;
  for (let y = top + 1; y < bottom; y += 7) {
    await page.mouse.move(x + 60, y);
    // The line is drawn on the next frame.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await expect(line(page)).toHaveCount(1);
    expect(Math.abs((await box(line(page))).y - y)).toBeLessThan(30);
  }
  expect(await rows(page)).toEqual(before);

  await page.keyboard.press("Escape");
  await expect(line(page)).toHaveCount(0);
  await expect(page.locator('[data-slot="tree-drag-label"]')).toHaveCount(0);
  await page.mouse.up();
  expect(await rows(page)).toEqual(before);
});

test("the line is indented to where the page lands", async ({ page }) => {
  await pickUp(page, "Budget");
  await pointAt(page, "Seed list", 0.2);
  await expect(line(page)).toBeVisible();
  const outside = await box(line(page));
  await pointAt(page, "Beans", 0.8);
  await expect
    .poll(async () => (await box(line(page))).x - outside.x)
    .toBeCloseTo(12, 0);
  const saved = page.waitForResponse((response) =>
    response.url().includes("tree.moveItem"),
  );
  await page.mouse.up();
  await saved;
  await page.reload();
  await expect(row(page, "Budget")).toBeVisible();
  expect((await rows(page)).map(([name]) => name)).toEqual([
    "Beds",
    "Tomatoes",
    "Beans",
    "Budget",
    "Seed list",
    "Watering",
    "Archive",
  ]);
});

test("a closed folder opens under a held page, and closes again after the drop", async ({
  page,
}) => {
  await pickUp(page, "Watering");
  await pointAt(page, "Archive", 0.5);
  await expect(row(page, "Last year")).toBeVisible();
  const saved = page.waitForResponse((response) =>
    response.url().includes("tree.moveItem"),
  );
  await page.mouse.up();
  await saved;
  await expect(row(page, "Last year")).toHaveCount(0);
  await expect(row(page, "Watering")).toHaveCount(0);
  const archive = tree(page).getByRole("button", {
    exact: true,
    name: "Expand Archive",
  });
  await archive.click();
  await expect(row(page, "Last year")).toBeVisible();
  const names = (await rows(page)).map(([name]) => name);
  expect(names.slice(-4)).toEqual([
    "Archive",
    "Watering",
    "Last year",
    "Budget",
  ]);
});

test("the open page can move into a closed folder without opening it", async ({
  page,
}) => {
  await tree(page).getByRole("link", { name: "Seed list" }).click();
  await expect(page).toHaveURL(/\/pages\/[^/]+$/);
  await pickUp(page, "Seed list");
  await pointAt(page, "Archive", 0.5);
  await expect(line(page)).toBeVisible();
  const saved = page.waitForResponse((response) =>
    response.url().includes("tree.moveItem"),
  );
  await page.mouse.up();
  await saved;
  await expect(row(page, "Seed list")).toHaveCount(0);
  // Where the open page is gets loaded again after the move.
  await page.waitForLoadState("networkidle");
  await expect(
    tree(page).getByRole("button", { exact: true, name: "Expand Archive" }),
  ).toBeVisible();
});

test("the list on a folder's own page shows the same line", async ({
  page,
}) => {
  await tree(page).getByRole("link", { name: "Open Beds" }).click();
  await expect(page).toHaveURL(/\/folders\/[^/]+$/);
  const list = page.locator("main [data-tree-row]");
  await expect(list).toHaveCount(2);
  const first = await box(list.first());
  const last = await box(list.last());
  await page.mouse.move(first.x + 80, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(last.x + 80, last.y + last.height * 0.9, { steps: 5 });
  await expect(line(page)).toBeVisible();
  expect((await box(line(page))).y).toBeCloseTo(last.y + last.height - 1, 0);
  const saved = page.waitForResponse((response) =>
    response.url().includes("tree.moveItem"),
  );
  await page.mouse.up();
  await saved;
  await expect(list.first()).toHaveAttribute("data-tree-label", "Beans");
});
