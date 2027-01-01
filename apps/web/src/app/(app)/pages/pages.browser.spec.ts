import { browserFixture, fixtureId } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";
import { expectPanelOpen } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.workspaceOwner}`;

test.use({ workspaceReview: true });

test("a page is found by its name, and Folders counts the pages in each", {
  tag: "@computer",
}, async ({ page }) => {
  await page.goto(`${home}/pages`);
  const pages = page.getByRole("table", { name: "Pages" });
  const garden = pages.getByRole("link", { name: "Small balcony garden" });
  const lentils = pages.getByRole("link", { name: "Lemon & herb lentils" });
  await expect(lentils).toBeVisible();
  await page.getByRole("searchbox", { name: "Search by name" }).fill("garden");
  await expect(lentils).toBeHidden();
  await expect(garden).toBeVisible();

  await page.getByRole("link", { exact: true, name: "Folders" }).click();
  await expect(
    page.getByRole("table", { name: "Folders" }).getByRole("row", {
      name: "Projects 2 pages",
    }),
  ).toBeVisible();
});

test("the path in the header leads from a page to its folder", {
  tag: "@phone",
}, async ({ page }) => {
  await page.goto(`${home}/pages/${fixtureId(1610)}`);
  await page
    .getByRole("button", { name: "Small balcony garden, show path" })
    .click();
  const path = page.getByRole("dialog", { name: "Path" });
  await expectPanelOpen(path);
  await path.getByRole("link", { exact: true, name: "Projects" }).click();
  await expect(page).toHaveURL(`${home}/folders/${fixtureId(1601)}`);
  await expect(path).toBeHidden();
  await expect(page.getByPlaceholder("New folder")).toHaveValue("Projects");
});

// The sidebar covers the Pages list on a phone.
test("the Pages list keeps up with the sidebar and the editor", {
  tag: "@computer",
}, async ({ page }) => {
  await page.goto(`${home}/pages`);
  const list = page.getByRole("table", { name: "Pages" });
  await expect(
    list.getByRole("link", { name: "Lemon & herb lentils" }),
  ).toBeVisible({ timeout: 60_000 });
  const sidebar = page.locator('[data-slot="sidebar"]');

  await sidebar.getByRole("button", { exact: true, name: "New page" }).click();
  const title = page.getByPlaceholder("New page");
  await expect(title).toHaveValue("", { timeout: 60_000 });
  await title.fill("Compost schedule");
  await expect(
    page.locator("header[data-hidden]").getByRole("status"),
  ).toContainText("Saved");

  await sidebar.getByRole("link", { exact: true, name: "Pages" }).click();
  const created = list.getByRole("link", { name: "Compost schedule" });
  await expect(created).toBeVisible();

  const row = sidebar
    .getByRole("link", { exact: true, name: "Compost schedule" })
    .locator("xpath=ancestor::li[1]");
  await row.hover();
  await row
    .getByRole("button", { exact: true, name: "Actions for Compost schedule" })
    .click();
  await page.getByRole("menuitem", { name: "Delete page" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete Page" });
  await confirm.getByRole("button", { exact: true, name: "Delete" }).click();
  // The list can't be found by role while the dialog covers it.
  await expect(confirm).toBeHidden();
  await expect(
    list.getByRole("link", { name: "Lemon & herb lentils" }),
  ).toBeVisible();
  await expect(created).toHaveCount(0);
});
