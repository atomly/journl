import { test as publicTest } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { expect } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

/** The app runs from a production build, which hides password sign-in. */
// biome-ignore lint/style/noProcessEnv: Playwright reads the server mode chosen for this run.
const productionBuild = process.env.BROWSER_TEST_SERVER === "build";

publicTest(
  "a visitor finds the policies, sign-in and the invite form",
  async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    const title = (name: string) =>
      page.getByRole("heading", { level: 1, name });
    await expect(title("A notebook for everyday life")).toBeVisible();
    await page.getByRole("button", { name: "Toggle color theme" }).click();
    await expect(page.locator("html")).toHaveClass(/\blight\b/);

    await page.getByRole("link", { name: "Privacy Policy" }).click();
    await expect(title("Privacy Policy")).toBeVisible();
    await page.getByRole("link", { name: "Terms of Service" }).click();
    await expect(title("Terms of Service")).toBeVisible();

    await page.goto("/");
    const navigation = page.getByRole("navigation", {
      name: "Public navigation",
    });
    await navigation.getByRole("link", { name: "Get started" }).click();
    await expect(
      page.getByRole("textbox", { name: "Invite code" }),
    ).toBeVisible();
    await page
      .getByRole("main")
      .getByRole("link", { exact: true, name: "Sign in" })
      .click();
    await expect(page).toHaveURL(/\/auth\/sign-in$/);
    await page.getByRole("link", { name: "Back to home" }).click();
    await expect(navigation).toBeVisible();

    // A private address asks to sign in, and is where that leads.
    await page.goto(`${home}/journal`);
    await expect(page).toHaveURL(
      `/auth/sign-in?redirectTo=${encodeURIComponent(`${home}/journal`)}`,
    );
  },
);

publicTest("a failed sign-in shows the server's message", async ({ page }) => {
  await page.route("**/api/auth/sign-in/social", (route) =>
    route.fulfill({
      json: { message: "Google is not responding" },
      status: 500,
    }),
  );
  await page.goto("/auth/sign-in");
  await page
    .getByRole("button", { name: "Continue with Google" })
    .click({ timeout: 60_000 });
  await expect(page.locator('[data-slot="toast"]')).toContainText(
    "Google is not responding",
  );
});

publicTest(
  "a wrong password is reported once, in the form",
  async ({ page }) => {
    publicTest.skip(
      productionBuild,
      "Password sign-in shows only in development and preview deployments.",
    );
    await page.route("**/api/auth/sign-in/email", (route) =>
      route.fulfill({
        json: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid" },
        status: 401,
      }),
    );
    await page.goto("/auth/sign-in");
    // Text typed before the page is interactive is cleared, so try again.
    await expect(async () => {
      await page
        .getByRole("textbox", { name: "Email" })
        .fill("a@example.invalid");
      await page
        .getByRole("textbox", { name: "Password" })
        .fill("wrong password");
      await page.getByRole("button", { exact: true, name: "Sign in" }).click();
      await expect(
        page.getByText("Check your email and password and try again."),
      ).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0);
  },
);
