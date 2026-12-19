import { expect, test } from "~/testing/browser/fixtures";

test("a subscriber sees when the plan renews and what it costs", async ({
  page,
}) => {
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

test.describe("without a subscription", () => {
  test.use({ otherOwner: true });

  test("the same page shows the free plan and offers an upgrade", async ({
    page,
  }) => {
    await page.goto("/subscription");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "Free" })).toBeVisible();
    await expect(main.getByText("You’re on the free plan.")).toBeVisible();
    await expect(
      main.getByRole("button", {
        name: "Upgrade to Browser Pro for $10.00 per month",
      }),
    ).toBeVisible();
  });
});
