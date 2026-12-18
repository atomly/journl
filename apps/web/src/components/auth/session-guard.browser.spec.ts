import { expect, type Page, test } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";

// These tests end sessions, so each signs in to its own instead of sharing the
// worker's session from the browser fixtures.

const GET_SESSION = "/api/auth/get-session";

async function signIn(page: Page, origin: string, email: string) {
  const response = await page.request.post("/api/auth/sign-in/email", {
    data: { email, password: browserFixture.password },
    headers: { Origin: origin },
    // The server closes idle connections, sometimes just as this one starts.
    maxRetries: 1,
  });
  expect(response.ok(), await response.text()).toBe(true);
}

/** Open a new page that contains saved text. */
async function openPage(page: Page, text: string) {
  const response = await page.request.post("/api/trpc/pages.create", {
    data: { json: { title: text } },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const path = `/pages/${(await response.json()).result.data.json.id}`;
  await page.goto(path);
  const editor = page.getByRole("textbox", { name: "Document editor" });
  await expect(editor).toBeEditable();
  await editor.focus();
  await page.keyboard.insertText(text);
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  return { editor, path };
}

/** Return to a tab. Playwright keeps every page focused, so send the event. */
async function focusTab(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

/** Sign in from the window that the dialog opens. */
async function signInFromDialog(page: Page, origin: string) {
  const opened = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Sign in" }).click();
  const popup = await opened;
  await expect(popup.getByRole("button", { name: "Google" })).toBeVisible();
  // Google is not reachable from tests. Continue where it returns to.
  await signIn(page, origin, browserFixture.email);
  const closed = popup.waitForEvent("close");
  // The window closes itself, so do not wait for this page to load.
  await popup.evaluate(() => window.location.assign("/auth/signed-in"));
  await closed;
}

const signInURL = (path: string) =>
  `/auth/sign-in?reauthenticate=true&redirectTo=${encodeURIComponent(path)}`;

test.beforeEach(async ({ page, baseURL }) => {
  await signIn(page, baseURL ?? "", browserFixture.email);
});

/** End the session on the server while the tab keeps its cookie. */
test.describe("after the session ends on the server", () => {
  let endSession: (page: Page) => Promise<void>;
  test.beforeEach(({ playwright, baseURL }) => {
    endSession = async (page) => {
      const request = await playwright.request.newContext({
        baseURL,
        storageState: await page.context().storageState(),
      });
      try {
        const response = await request.post("/api/auth/sign-out", {
          data: {},
          headers: { Origin: baseURL ?? "" },
        });
        expect(response.ok(), await response.text()).toBe(true);
      } finally {
        await request.dispose();
      }
    };
  });

  test("returning to the tab goes to sign-in and back to the same page", async ({
    page,
    baseURL,
  }) => {
    const { editor, path } = await openPage(page, "Saved before expiry");
    await endSession(page);
    await focusTab(page);
    await expect(page).toHaveURL(signInURL(path));
    // Shown once the page can handle clicks.
    await expect(
      page.getByRole("alert").filter({ hasText: "Sign in again" }),
    ).toBeVisible();

    // Google is not reachable from tests, so stop at the request.
    const returnAddresses: string[] = [];
    await page.route("**/api/auth/sign-in/social", (route) => {
      returnAddresses.push(route.request().postDataJSON().callbackURL);
      return route.fulfill({ json: { message: "Stopped here" }, status: 400 });
    });
    await page.getByRole("button", { name: "Google" }).click();
    await expect.poll(() => returnAddresses).toEqual([path]);

    await signIn(page, baseURL ?? "", browserFixture.email);
    await page.goto(path);
    await expect(editor).toHaveText("Saved before expiry");
  });

  test("an offline tab stays until it can check the session", async ({
    page,
    context,
  }) => {
    const { path } = await openPage(page, "Read me offline");
    await endSession(page);
    await context.setOffline(true);
    const failedCheck = page.waitForEvent("requestfailed", (request) =>
      request.url().includes(GET_SESSION),
    );
    await focusTab(page);
    await failedCheck;
    await expect(
      page.getByRole("document", { name: "Document content" }),
    ).toHaveText("Read me offline");
    await expect(page).toHaveURL(path);

    await context.setOffline(false);
    await expect(page).toHaveURL(signInURL(path));
  });

  test("unsaved edits and title wait for the user to sign in again", async ({
    page,
    baseURL,
  }) => {
    const { editor, path } = await openPage(page, "Saved.");
    const saves = "**/api/trpc/*{document.commit,pages.updateTitle}*";
    await page.route(saves, (route) => route.abort());
    await page.keyboard.insertText(" Typed before signing out.");
    await page.getByPlaceholder("New page").fill("Renamed before signing out");
    await endSession(page);
    await page.unroute(saves);
    await focusTab(page);

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("You’ve been signed out");
    // Signing in is the only way on.
    await expect(dialog.getByRole("button")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await expect(dialog).toBeVisible();

    await signInFromDialog(page, baseURL ?? "");
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(path);
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    await expect(editor).toBeEditable();
    await page.reload();
    await expect(editor).toHaveText("Saved. Typed before signing out.");
    await expect(page.getByPlaceholder("New page")).toHaveValue(
      "Renamed before signing out",
    );
  });

  test("typing after the session ended keeps the text", async ({
    page,
    baseURL,
  }) => {
    const { editor } = await openPage(page, "Saved.");
    await endSession(page);
    await page.keyboard.insertText(" Typed while signed out.");
    await expect(page.getByRole("alertdialog")).toContainText(
      "You’ve been signed out",
    );
    await signInFromDialog(page, baseURL ?? "");
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    await page.reload();
    await expect(editor).toHaveText("Saved. Typed while signed out.");
  });
});

test("signing out in another tab signs this one out", async ({
  page,
  context,
}) => {
  const { path } = await openPage(page, "Open in two tabs");
  const other = await context.newPage();
  await other.goto("/auth/sign-out");
  await expect(other).toHaveURL("/");
  await focusTab(page);
  await expect(page).toHaveURL(signInURL(path));
});

test("another user's sign-in replaces the first user's page", async ({
  page,
  baseURL,
}) => {
  await openPage(page, "Only for the first user");
  await signIn(page, baseURL ?? "", browserFixture.otherEmail);
  const reloaded = page.waitForEvent("load");
  await focusTab(page);
  await reloaded;
  await expect(page.getByText("Only for the first user")).toHaveCount(0);
});

test("unsaved edits never reach another user who signed in", async ({
  page,
  baseURL,
}) => {
  const { editor } = await openPage(page, "Mine.");
  await signIn(page, baseURL ?? "", browserFixture.otherEmail);
  await page.keyboard.insertText(" Also mine.");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(`Sign in as ${browserFixture.email}`);
  await expect(dialog.getByRole("button")).toHaveCount(0);

  await signInFromDialog(page, baseURL ?? "");
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  await page.reload();
  await expect(editor).toHaveText("Mine. Also mine.");
});
