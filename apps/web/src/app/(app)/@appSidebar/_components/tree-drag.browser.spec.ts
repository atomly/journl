import { expect, test } from "~/testing/browser/fixtures";
import {
  addPages,
  addWorkspace,
  removeAddedWorkspaces,
} from "~/testing/browser/workspaces";

// A folder opens at once, so its rows are in their places for the drag.
test.use({ contextOptions: { reducedMotion: "reduce" } });
test.afterEach(({ page }) => removeAddedWorkspaces(page));

// `tree-drag.stories.tsx` shows where the line is, and that no row moves.
test("a page moves into an open folder", { tag: "@computer" }, async ({
  page,
}) => {
  const { id } = await addWorkspace(page, "Garden", "Sprout");
  await addPages(page, id, [["Beds", ["Tomatoes", "Beans"]], "Budget"]);
  await page.goto(`/w/${id}/pages`);
  const tree = page.getByRole("region", { name: "Page tree" });
  const row = (name: string) => tree.getByRole("link", { exact: true, name });
  const line = page.locator('[data-slot="tree-drop-line"]');
  await tree.getByRole("button", { exact: true, name: "Expand Beds" }).click();

  await row("Budget").hover();
  await page.mouse.down();
  // The top edge of a row is the place above it.
  await row("Beans").hover({ position: { x: 20, y: 2 } });
  await expect(line).toBeVisible();
  const saved = page.waitForResponse("**/api/trpc/**tree.moveItem**");
  await page.mouse.up();
  await saved;
  await expect(line).toBeHidden();

  // A row has buttons too, and their names count as its text.
  const rows = tree.locator("[data-tree-row]");
  const order = [/Beds/, /Tomatoes/, /Budget/, /Beans/];
  await expect(rows).toHaveText(order);
  await page.reload();
  await expect(rows).toHaveText(order);
});
