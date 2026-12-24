import { browserFixture, fixtureId } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

test.use({ workspaceReview: true });

test("Pages filters by name and shows folder counts", async ({
  page,
  isMobile,
}) => {
  if (!isMobile) await page.setViewportSize({ height: 1080, width: 1920 });
  await page.goto("/pages");
  const header = page.locator("header[data-hidden]");
  await expect(header.getByText("Pages", { exact: true })).toBeVisible();
  const pages = page.getByRole("table", { name: "Pages" });
  const garden = pages.getByRole("link", { name: "Small balcony garden" });
  const lentils = pages.getByRole("link", { name: "Lemon & herb lentils" });
  await expect(lentils).toBeVisible({ timeout: 60_000 });
  const search = page.getByRole("searchbox", { name: "Search by name" });
  await search.fill("garden");
  await expect(garden).toBeVisible();
  const gardenUrl = await garden.getAttribute("href");
  if (!gardenUrl) throw new Error("The page link is missing a URL");
  await expect(lentils).toHaveCount(0);
  await search.clear();
  await expect(lentils).toBeVisible();
  await page.getByRole("link", { exact: true, name: "Folders" }).click();
  const folders = page.getByRole("table", { name: "Folders" });
  const projects = folders.getByRole("link", {
    exact: true,
    name: "Projects",
  });
  await expect(
    folders.getByRole("row").filter({
      has: page.getByRole("link", { exact: true, name: "Projects" }),
    }),
  ).toContainText("2 pages");
  await projects.click();
  const title = page.getByPlaceholder("New folder");
  await expect(title).toHaveValue("Projects", { timeout: 60_000 });
  await page.goto(gardenUrl);
  await expect(page).toHaveURL(/\/pages\//);
  await expect(header).toContainText("Small balcony garden");
  const folder = header.getByRole("link", { exact: true, name: "Projects" });
  await expect(folder).toHaveCount(isMobile ? 0 : 1);
  await expect(header.locator("[data-save-status]")).toContainText("Saved");
});

test("the header leads from a page to its folder", async ({
  page,
  isMobile,
}) => {
  await page.goto(`/pages/${fixtureId(1610)}`);
  const header = page.locator("header[data-hidden]");
  const path = page.getByRole("dialog", { name: "Path" });
  if (isMobile) {
    await header
      .getByRole("button", { name: "Small balcony garden, show path" })
      .click({ timeout: 60_000 });
    await expect(
      path.getByRole("link", { name: "Small balcony garden" }),
    ).toHaveAttribute("aria-current", "page");
  }
  await (isMobile ? path : header)
    .getByRole("link", { exact: true, name: "Projects" })
    .click();
  await expect(page).toHaveURL(
    `/w/${browserFixture.workspaceOwner}/folders/${fixtureId(1601)}`,
  );
  await expect(path).toBeHidden();
  await expect(page.getByPlaceholder("New folder")).toHaveValue("Projects", {
    timeout: 60_000,
  });
});

test("a rename and a deletion can be canceled", async ({ page }) => {
  await page.goto("/pages");
  const row = page
    .getByRole("table", { name: "Pages" })
    .getByRole("row")
    .filter({
      has: page.getByRole("link", {
        exact: true,
        name: "Small balcony garden",
      }),
    });
  const garden = row.getByRole("link", { name: "Small balcony garden" });
  const actions = row.getByRole("button", { name: /actions/i });
  await garden.focus();
  await actions.click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const title = page.getByLabel("Page title");
  await title.fill("Unsaved title");
  await title.press("Escape");
  await expect(garden).toBeVisible();

  await garden.focus();
  await actions.click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete Page" });
  await expect(confirm).toContainText("Small balcony garden");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  await expect(garden).toBeVisible();
});

test("a page that cannot be duplicated says so", async ({ page }) => {
  await page.goto("/pages");
  const row = page
    .getByRole("table", { name: "Pages" })
    .getByRole("row")
    .filter({ hasText: "Small balcony garden" });
  await page.route("**/api/trpc/pages.duplicate?*", (route) => route.abort());
  // The button only appears on hover where there is a mouse.
  await row.hover({ timeout: 60_000 });
  await row
    .getByRole("button", { name: /actions/i })
    .click({ timeout: 60_000 });
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(page.locator('[data-slot="toast"]')).toContainText(
    "Couldn't duplicate the page. Please try again.",
  );
});
