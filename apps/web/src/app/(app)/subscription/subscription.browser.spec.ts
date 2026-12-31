import { expect, test } from "~/testing/browser/fixtures";

test("a subscriber sees when the plan renews and what it costs", {
  tag: "@computer",
}, async ({ page }) => {
  await page.goto("/subscription");
  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { name: "Browser Pro" }),
  ).toBeVisible();
  await expect(main.getByText("Active", { exact: true })).toBeVisible();
  await expect(
    main.getByText("Renews on January 1, 2099 for $10.00."),
  ).toBeVisible();
  await expect(
    main.getByRole("progressbar", { name: "AI usage" }),
  ).toBeVisible();
  await expect(
    main.getByRole("button", { name: "Manage subscription" }),
  ).toBeVisible();
});
