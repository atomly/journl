import { expect, test } from "~/testing/browser/fixtures";
import {
  addPages,
  addWorkspace,
  openNavigation,
  removeAddedWorkspaces,
} from "~/testing/browser/workspaces";

test.afterEach(({ page }) => removeAddedWorkspaces(page));

test("an open folder is still open after a reload, and leads to its pages", async ({
  isMobile,
  page,
}) => {
  const { id } = await addWorkspace(page, "Garden", "Sprout");
  await addPages(page, id, [["Beds", ["Tulips"]]]);
  await page.goto(`/w/${id}/journal`);
  await openNavigation(page, isMobile);
  await page.getByRole("button", { exact: true, name: "Expand Beds" }).click();
  const tulips = page.getByRole("link", { exact: true, name: "Tulips" });
  await expect(tulips).toBeVisible();
  await page.reload();
  await openNavigation(page, isMobile);
  await expect(tulips).toBeVisible();
  // A finger can't hover, so this button always shows.
  if (isMobile)
    await expect(
      page.getByRole("button", { exact: true, name: "Actions for Tulips" }),
    ).toHaveCSS("opacity", "1");
  await tulips.click();
  await expect(page.getByPlaceholder("New page")).toHaveValue("Tulips");
});
