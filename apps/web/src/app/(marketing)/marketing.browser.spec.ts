import { test as publicTest } from "@playwright/test";
import { expect, test } from "~/testing/browser/fixtures";

test("signed-in visitors land in the journal", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/journal$/);
});

publicTest(
  "the public marketing hero and invitation link load",
  async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /give your knowledge a home/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /get started with an invitation/i }),
    ).toHaveAttribute("href", "/invite");
  },
);
