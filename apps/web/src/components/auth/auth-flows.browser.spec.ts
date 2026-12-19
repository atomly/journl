import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

const SOCIAL_SIGN_IN = "**/api/auth/sign-in/social";

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("signing up sends the invite code to the chosen provider", async ({
    page,
  }) => {
    await page.goto("/auth/sign-in");
    await page.getByRole("link", { name: "Sign up" }).click();
    await page
      .getByRole("textbox", { name: "Invite code" })
      .fill(browserFixture.inviteCode);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/auth\/sign-up\?invite=/);

    // Google and GitHub are not reachable from tests, so stop at the request.
    const requests: unknown[] = [];
    await page.route(SOCIAL_SIGN_IN, (route) => {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ json: { message: "Stopped here" }, status: 400 });
    });
    await page.getByRole("button", { name: "Google" }).click();
    await expect
      .poll(() => requests)
      .toEqual([
        expect.objectContaining({
          additionalData: { inviteCode: browserFixture.inviteCode },
          provider: "google",
          requestSignUp: true,
        }),
      ]);
    // People see the reason the server gave.
    await expect(page.locator('[data-slot="toast"]')).toContainText(
      "Stopped here",
    );
  });
});

test("account menu items are links", async ({ page }, info) => {
  await page.goto("/journal");
  if (info.project.name === "mobile-webkit")
    await page.getByRole("button", { name: "Toggle Sidebar" }).first().click();
  await page
    .locator('[data-sidebar="footer"] button[aria-haspopup="menu"]')
    .click();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Settings" }),
  ).toHaveAttribute("href", "/account/settings");
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Sign Out" }),
  ).toHaveAttribute("href", "/auth/sign-out");
});

test("linking an account returns to account security", async ({ page }) => {
  await page.goto("/account/security");
  const requests: unknown[] = [];
  await page.route("**/api/auth/link-social", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { message: "Stopped here" }, status: 400 });
  });
  await page.getByRole("button", { name: "Link your Google account" }).click();
  await expect
    .poll(() => requests)
    .toEqual([
      expect.objectContaining({
        callbackURL: "/account/security",
        provider: "google",
      }),
    ]);
});

test("a session list that fails to load shows the server's reason", async ({
  page,
}) => {
  await page.route("**/api/auth/list-sessions", (route) =>
    route.fulfill({
      json: { code: "SESSIONS_UNAVAILABLE", message: "Sessions are offline" },
      status: 400,
    }),
  );
  await page.goto("/account/security");
  await expect(
    page.getByRole("alert").filter({ hasText: "Sessions are offline" }),
  ).toBeVisible();
});

test.describe("sessions", () => {
  // Another account, so revoking cannot end a session that other tests share.
  test.use({ otherOwner: true });

  test("revoking another session signs that device out", async ({
    baseURL,
    page,
    playwright,
  }) => {
    const device = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Origin: new URL(baseURL ?? "").origin },
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0",
    });
    const signedIn = await device.post("/api/auth/sign-in/email", {
      data: {
        email: browserFixture.otherEmail,
        password: browserFixture.password,
      },
    });
    expect(signedIn.ok()).toBe(true);

    await page.goto("/account/security");
    await expect(page.getByText("Current session")).toBeVisible();
    await page
      .locator('[data-slot="item"]')
      .filter({ hasText: "Firefox, Windows" })
      .getByRole("button", { name: "Revoke session" })
      .click();
    await expect(page.getByText("Session revoked successfully")).toBeVisible();
    const session = await device.get("/api/auth/get-session");
    expect(await session.json()).toBeNull();
    await device.dispose();
  });
});
