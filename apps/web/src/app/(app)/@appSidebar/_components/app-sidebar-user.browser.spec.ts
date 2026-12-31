import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";
import { openNavigation } from "~/testing/browser/workspaces";

test("a theme from Settings is the theme everywhere, and stays", async ({
  isMobile,
  page,
}) => {
  const html = page.locator("html");
  await page.goto("/account/settings");
  await page.getByRole("radio", { name: /^Dark\b/ }).click();
  await expect(html).toHaveClass(/\bdark\b/);

  await page.goto(`/w/${browserFixture.workspaces.owner}/journal`);
  await expect(html).toHaveClass(/\bdark\b/);
  await openNavigation(page, isMobile);
  await page
    .locator('[data-sidebar="footer"] button[aria-haspopup="menu"]')
    .click();
  await page.getByRole("tab", { exact: true, name: "Light" }).click();
  await expect(html).toHaveClass(/\blight\b/);
  await page.reload();
  await expect(html).toHaveClass(/\blight\b/);
});
