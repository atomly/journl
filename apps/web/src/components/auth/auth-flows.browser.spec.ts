import type { Page } from "@playwright/test";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import { expect, requests, test } from "~/testing/browser/fixtures";
import { pageText, saveStatus } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const SOCIAL_SIGN_IN = "**/api/auth/sign-in/social";
const CODE = "**/_next/static/chunks/*.js";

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

  // On a slow connection the buttons show long before the page's code is there.
  test("an invite code and Google work before the page's code has loaded", async ({
    page,
  }) => {
    let load = () => {};
    let loaded = Promise.resolve();
    const holdCode = () => {
      loaded = new Promise((resolve) => {
        load = resolve;
      });
    };
    await page.route(CODE, async (route) => {
      await loaded;
      await route.continue();
    });
    holdCode();
    await page.goto("/invite", { waitUntil: "commit" });
    await page
      .getByRole("textbox", { name: "Invite code" })
      .fill(browserFixture.inviteCode);
    await page.getByRole("button", { name: "Continue" }).click();
    const loadInvite = load;
    holdCode();
    loadInvite();
    await page.waitForURL(/\/auth\/sign-up\?invite=/, { waitUntil: "commit" });

    const requests: unknown[] = [];
    await page.route(SOCIAL_SIGN_IN, (route) => {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ json: { message: "Stopped here" }, status: 400 });
    });
    await page.getByRole("button", { name: "Google" }).click();
    expect(requests).toEqual([]);
    load();
    await expect
      .poll(() => requests)
      .toEqual([
        expect.objectContaining({
          additionalData: { inviteCode: browserFixture.inviteCode },
          provider: "google",
        }),
      ]);
  });
});

async function openAccountMenu(page: Page, project: string) {
  if (project === "mobile-webkit")
    await page.getByRole("button", { name: "Toggle Sidebar" }).first().click();
  await page
    .locator('[data-sidebar="footer"] button[aria-haspopup="menu"]')
    .click();
}

test("account menu items are links", async ({ page }, info) => {
  await page.goto(`${home}/journal`);
  await openAccountMenu(page, info.project.name);
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Settings" }),
  ).toHaveAttribute("href", "/account/settings");
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Sign Out" }),
  ).toHaveAttribute("href", "/auth/sign-out");
});

test("signing out keeps the page loaded but drops private pages", async ({
  page,
}, info) => {
  await page.goto("/account/settings");
  await page.goto(`${home}/journal`);
  // A document load would remove this.
  await page.evaluate(() => {
    document.documentElement.dataset.sameDocument = "true";
  });
  await openAccountMenu(page, info.project.name);
  await page.getByRole("menuitem", { exact: true, name: "Sign Out" }).click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("navigation", { name: "Public navigation" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute(
    "data-same-document",
    "true",
  );

  await page.goBack();
  await expect(page).toHaveURL(/\/auth\/sign-in/);
  await expect(page.locator('[data-sidebar="footer"]')).toHaveCount(0);
});

test("signing out still drops private pages when the cache cannot be cleared", async ({
  page,
}, info) => {
  await page.goto(`${home}/journal`);
  await page.evaluate(() => {
    document.documentElement.dataset.sameDocument = "true";
  });
  await openAccountMenu(page, info.project.name);
  // Server actions are the only requests that post to this page.
  await page.route("**/auth/sign-out", (route) =>
    route.request().method() === "POST" &&
    !route.request().url().includes("/api/")
      ? route.abort()
      : route.fallback(),
  );
  await page.getByRole("menuitem", { exact: true, name: "Sign Out" }).click();
  await expect(page).toHaveURL("/");
  // It loaded the page instead.
  await expect(page.locator("html")).not.toHaveAttribute("data-same-document");
  await page.goBack();
  await expect(page).toHaveURL(/\/auth\/sign-in/);
});

test("signing out asks before it drops unsaved edits", async ({
  page,
}, info) => {
  await page.goto(`${home}/pages/${fixtureId(25)}`);
  await page.route(requests.saves, (route) => route.abort());
  const writing = `Not saved yet ${crypto.randomUUID()}`;
  const editor = pageText(page);
  await editor.fill(writing);
  await expect(saveStatus(page)).toContainText("Offline");

  await openAccountMenu(page, info.project.name);
  await page.getByRole("menuitem", { exact: true, name: "Sign Out" }).click();
  await page
    .getByRole("alertdialog", { name: "Sign out and lose unsent edits?" })
    .getByRole("button", { name: "Stay signed in" })
    .click();

  await expect(page).toHaveURL(
    `/w/${browserFixture.workspaces.owner}/pages/${fixtureId(25)}`,
  );
  // On a phone the navigation is still open over the note.
  await expect(page.getByText(writing)).toBeVisible();
  const session = await page.request.get("/api/auth/get-session");
  expect(await session.json()).not.toBeNull();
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
