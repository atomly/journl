import { test as publicTest } from "@playwright/test";
import { expect, test } from "~/testing/browser/fixtures";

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
          name: /give your knowledge a home/i,
        }),
      ).toBeVisible();
      const hero = page.getByRole("img", {
        name: "Journl All pages workspace with sample notes",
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
        .toBeGreaterThan(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
    },
  );
}

publicTest(
  "the hero backdrop loops and respects reduced motion",
  async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const hero = page.locator(".marketing-hero");
    const backdropMotion = () =>
      hero.evaluate((element) => {
        const style = getComputedStyle(element, "::before");
        return {
          iterations: style.animationIterationCount,
          name: style.animationName,
          path: style.offsetPath,
        };
      });
    const active = await backdropMotion();
    expect(active.name).toBe("marketing-hero-drift");
    expect(active.iterations).toBe("infinite");
    expect(active.path).toMatch(/^path\(/);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect
      .poll(backdropMotion)
      .toMatchObject({ name: "none", path: "none" });
  },
);

publicTest("the footer links to public policy pages", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "Footer" });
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

  await page.goto("/journal");
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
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
