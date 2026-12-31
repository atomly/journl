import { expect, type Page, test } from "~/testing/browser/late";
import { browserFixture } from "~/testing/browser/data";
import { requests } from "~/testing/browser/fixtures";
import { saveStatus } from "~/testing/browser/writing";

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
  const response = await page.request.post("/api/trpc/tree.createPage", {
    data: { json: { destination: { parent_node_id: null }, title: text } },
    headers: { "x-workspace-id": browserFixture.workspaces.owner },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const path = `/w/${browserFixture.workspaces.owner}/pages/${(await response.json()).result.data.json.page.id}`;
  await page.goto(path);
  const editor = page.getByRole("textbox", { name: "Document editor" });
  await expect(editor).toBeEditable();
  await editor.focus();
  await page.keyboard.insertText(text);
  await expect(saveStatus(page)).toContainText("Saved");
  return { editor, path };
}

/**
 * Return to a tab. Playwright keeps every page focused, so send the event.
 *
 * Without a session, the tab can also leave by itself, just before or while it
 * gets the focus: when another tab signs out, or when a request is refused. A
 * note asks for its backlinks a second after it was saved. Then the page is
 * gone. Its new address says if it left for the right place.
 */
async function focusTab(page: Page) {
  await page
    .evaluate(() => window.dispatchEvent(new Event("focus")))
    .catch((error: Error) => {
      if (!error.message.includes("Execution context was destroyed"))
        throw error;
    });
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
    // Offline first, or the tab could hear that its session has ended.
    await context.setOffline(true);
    await endSession(page);
    const failedCheck = page.waitForEvent("requestfailed", (request) =>
      request.url().includes(GET_SESSION),
    );
    await focusTab(page);
    await failedCheck;
    // This device keeps unsent edits, so writing continues offline.
    const editor = page.getByRole("textbox", { name: "Document editor" });
    await expect(editor).toHaveText("Read me offline");
    await expect(editor).toBeEditable();
    await expect(page).toHaveURL(path);

    await context.setOffline(false);
    await expect(page).toHaveURL(signInURL(path));
  });

  test("a tab with unsaved edits signs in again, and then saves them", async ({
    page,
    baseURL,
  }) => {
    const { path } = await openPage(page, "Saved.");
    await page.route(requests.saves, (route) => route.abort());
    await page.keyboard.insertText(" Not saved yet.");
    await expect(saveStatus(page)).toContainText("Offline");
    await endSession(page);
    await focusTab(page);
    await expect(page).toHaveURL(signInURL(path));

    await page.unroute(requests.saves);
    await signIn(page, baseURL ?? "", browserFixture.email);
    await page.goto(path);
    await expect(page.getByText("Saved. Not saved yet.")).toBeVisible();
    await expect(saveStatus(page)).toContainText("Saved");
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
