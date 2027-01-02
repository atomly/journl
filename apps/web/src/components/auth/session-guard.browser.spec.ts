import { expect, type Page, test } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { requests } from "~/testing/browser/fixtures";
import { saveStatus } from "~/testing/browser/writing";

// These tests end sessions, so each signs in to its own instead of sharing the
// worker's session from the browser fixtures.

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

  test("returning to the tab goes to sign-in and back to the same page", {
    tag: "@computer",
  }, async ({ page, baseURL }) => {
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
});

test("text typed after someone else signed in waits for the one who typed it", {
  tag: "@computer",
}, async ({ page, baseURL }) => {
  const { editor, path } = await openPage(page, "Mine");
  // A question that was never sent keeps this tab open.
  const question = page.getByPlaceholder("Ask anything...");
  await question.fill("Not sent yet");

  await signIn(page, baseURL ?? "", browserFixture.otherEmail);
  const answer = page.waitForResponse(requests.saves);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText(", and more");
  expect((await answer).status()).toBe(401);
  await expect(editor).toHaveText("Mine, and more");

  // With nothing left to lose, the tab opens again for the other person.
  const reloaded = page.waitForEvent("load");
  await question.fill("");
  await reloaded;
  await expect(editor).toBeHidden();

  await signIn(page, baseURL ?? "", browserFixture.email);
  await page.goto(path);
  await expect(editor).toHaveText("Mine, and more");
  await expect(saveStatus(page)).toContainText("Saved");
});
