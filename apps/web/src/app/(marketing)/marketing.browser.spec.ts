import { test as publicTest } from "~/testing/browser/late";
import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

/** The app runs from a production build, which hides password sign-in. */
// biome-ignore lint/style/noProcessEnv: Playwright reads the server mode chosen for this run.
const productionBuild = process.env.BROWSER_TEST_SERVER === "build";

test("signed-in visitors land in the journal", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/journal$/);
});

for (const theme of ["light", "dark"]) {
  publicTest(
    `the ${theme} marketing hero loads at the current viewport`,
    async ({ page, isMobile }) => {
      await page.addInitScript(
        (value) => localStorage.setItem("theme", value),
        theme,
      );
      await page.goto("/");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: /a notebook for everyday life/i,
        }),
      ).toBeVisible();
      const hero = page.getByRole("img", {
        name: "Journl pages with sample notes",
      });
      await expect(hero).toHaveCount(1);
      await expect(hero).toHaveAttribute(
        "src",
        `/marketing/library-${theme}${isMobile ? "-mobile" : ""}.webp`,
      );
      // Native image loading can be deferred until the hero reaches the viewport.
      await hero.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          hero.evaluate((image) => (image as HTMLImageElement).naturalWidth),
        )
        .toBeGreaterThanOrEqual(isMobile ? 1170 : 2880);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
    },
  );
}

publicTest("the hero stays centered across breakpoints", async ({ page }) => {
  await page.goto("/");
  for (const width of [320, 612, 700, 701, 1024, 1440]) {
    await page.setViewportSize({ height: 900, width });
    await page.evaluate(() => document.fonts.ready);
    for (const selector of [
      ".marketing-hero-mark",
      "h1",
      ".hero-description p",
      ".hero-description > a",
      ".product-frame",
    ]) {
      const offset = await page.locator(selector).evaluate((node) => {
        const box = node.getBoundingClientRect();
        return Math.abs(
          box.left + box.width / 2 - document.documentElement.clientWidth / 2,
        );
      });
      expect(offset, `${selector} at ${width}px`).toBeLessThan(1);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});

publicTest("the footer links to public policy pages", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "Footer" });
  await expect(footer.locator('a[href="/invite"]')).toHaveCount(0);
  await footer.getByRole("link", { name: "Privacy Policy" }).click();
  await expect(page).toHaveURL("/privacy");
  await expect(
    page.getByRole("heading", { name: "Privacy Policy" }),
  ).toBeVisible();
  const contact = page.getByRole("link", { name: "atomlysoftware@gmail.com" });
  await expect(contact).toHaveAttribute(
    "href",
    "mailto:atomlysoftware@gmail.com",
  );

  await page.getByRole("link", { name: "Terms of Service" }).click();
  await expect(page).toHaveURL("/terms");
  await expect(
    page.getByRole("heading", { name: "Terms of Service" }),
  ).toBeVisible();
  await expect(contact).toBeVisible();
});

publicTest("public navigation opens sign-in", async ({ page }) => {
  await page.goto("/");
  const signIn = page
    .getByRole("navigation", { name: "Public navigation" })
    .getByRole("link", { name: "Sign in" });
  await signIn.click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  await expect(
    page.getByRole("main").getByRole("link", { name: "Back to home" }),
  ).toBeVisible();

  await page.goto(`${home}/journal`);
  // Signing in opens the page that was asked for.
  await expect(page).toHaveURL(
    `/auth/sign-in?redirectTo=${encodeURIComponent(`${home}/journal`)}`,
  );
  await expect(
    page.getByRole("main").getByRole("link", { name: "Back to home" }),
  ).toBeVisible();
});

publicTest("public navigation opens the invite form", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Public navigation" })
    .getByRole("link", { name: "Get started" })
    .click();
  await expect(page.getByText("Join Journl", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/invite$/);
  const authPage = page.getByRole("main");
  await expect(
    authPage.getByRole("link", { name: "Back to home" }),
  ).toBeVisible();

  await authPage.getByRole("link", { exact: true, name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  await page.goBack();
  await expect(
    authPage.getByRole("textbox", { name: "Invite code" }),
  ).toBeVisible();
});

publicTest(
  "the color toggle preserves the selected theme",
  async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/");
    const root = page.locator("html");
    const toggle = page.getByRole("button", { name: "Toggle color theme" });
    await expect(root).toHaveClass(/\bdark\b/);
    await toggle.press("Enter");
    await expect(root).toHaveClass(/\blight\b/);
    await page.reload();
    await expect(root).toHaveClass(/\blight\b/);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await toggle.click();
    await expect(root).toHaveClass(/\bdark\b/);
    await expect(root).not.toHaveAttribute("data-theme-reveal", "");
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
