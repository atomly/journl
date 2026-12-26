import type { Browser, BrowserContext, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  refuseSaves,
  requests,
  test,
} from "~/testing/browser/fixtures";
import { pageText, saveStatus } from "~/testing/browser/writing";

const COMMITS = requests.saves;
const body = (page: Page) => pageText(page);
const status = (page: Page) => saveStatus(page);

async function createPage(page: Page, title: string) {
  const response = await page.request.post("/api/trpc/pages.create", {
    data: { json: { title } },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { id } = (await response.json()).result.data.json;
  return `/pages/${id}`;
}

/**
 * Writes kept on this device, without creating the database.
 *
 * Nothing on screen tells when a write is on the device. The name is part of the
 * stored format: another name would lose the edits of people who update.
 */
function keptRecords(page: Page) {
  return page.evaluate(async () => {
    const databases = await indexedDB.databases();
    if (!databases.some(({ name }) => name === "better-editor-unsent-edits"))
      return 0;
    return new Promise<number>((resolve, reject) => {
      const opening = indexedDB.open("better-editor-unsent-edits");
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const database = opening.result;
        const counting = database
          .transaction("edits")
          .objectStore("edits")
          .count();
        counting.onsuccess = () => {
          database.close();
          resolve(counting.result);
        };
      };
    });
  });
}

/** Open a page, then type while no save can reach the server. */
async function typeUnsent(page: Page, path: string, text: string) {
  await page.goto(path);
  await expect(body(page)).toBeEditable();
  await body(page).focus();
  await page.keyboard.insertText("Saved first.");
  await expect(status(page)).toContainText("Saved");
  await page.route(COMMITS, (route) => route.abort());
  await page.keyboard.insertText(text);
  await expect.poll(() => keptRecords(page)).toBe(1);
}

/** Let saves through again, and retry now instead of after the backoff. */
async function allowSaves(page: Page) {
  await page.unroute(COMMITS);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}

/**
 * Record each time the browser asks before leaving. The leave goes ahead, so
 * a prompt fails the check that follows instead of stalling the navigation.
 */
function recordLeavePrompts(page: Page) {
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });
  return asked;
}

/** What the server saved, seen from a browser without kept edits. */
async function savedText(
  browser: Browser,
  context: BrowserContext,
  path: string,
) {
  const fresh = await browser.newContext({
    storageState: await context.storageState(),
  });
  try {
    const page = await fresh.newPage();
    await page.goto(path);
    await expect(body(page)).toBeEditable();
    return await body(page).innerText();
  } finally {
    await fresh.close();
  }
}

test("edits typed while saves fail survive a reload and save without asking", async ({
  browser,
  context,
  page,
}) => {
  const path = await createPage(page, "Kept across a reload");
  await typeUnsent(page, path, " Typed while saves fail.");
  const asked = recordLeavePrompts(page);

  await page.reload();
  await expect(body(page)).toHaveText("Saved first. Typed while saves fail.");
  expect(asked).toEqual([]);
  await allowSaves(page);
  await expect(status(page)).toContainText("Saved");
  await expect.poll(() => keptRecords(page)).toBe(0);
  expect(await savedText(browser, context, path)).toBe(
    "Saved first. Typed while saves fail.",
  );
});

test("edits come back after the tab closes", async ({
  browser,
  context,
  page,
}) => {
  const path = await createPage(page, "Kept after closing");
  await typeUnsent(page, path, " Left in a closed tab.");
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(path);
  await expect(body(reopened)).toHaveText("Saved first. Left in a closed tab.");
  await expect(status(reopened)).toContainText("Saved");
  await expect.poll(() => keptRecords(reopened)).toBe(0);
  expect(await savedText(browser, context, path)).toBe(
    "Saved first. Left in a closed tab.",
  );
});

test("two tabs restoring the same edits save one copy", async ({
  browser,
  context,
  page,
}) => {
  const path = await createPage(page, "Restored by two tabs");
  await typeUnsent(page, path, " Only once.");
  await page.close();

  const [first, second] = await Promise.all([
    context.newPage(),
    context.newPage(),
  ]);
  await Promise.all([first.goto(path), second.goto(path)]);
  for (const tab of [first, second]) {
    await expect(body(tab)).toHaveText("Saved first. Only once.");
    await expect(status(tab)).toContainText("Saved");
  }
  expect(await savedText(browser, context, path)).toBe(
    "Saved first. Only once.",
  );
});

/** Sign out from the account menu, and give up what is not saved. */
async function signOutAnyway(page: Page, project: string) {
  if (project === "mobile-webkit")
    await page.getByRole("button", { name: "Toggle Sidebar" }).first().click();
  await page
    .locator('[data-sidebar="footer"] button[aria-haspopup="menu"]')
    .click();
  await page.getByRole("menuitem", { exact: true, name: "Sign Out" }).click();
  // Signing out deletes them, so Journl asks first.
  await page
    .getByRole("alertdialog", { name: "Sign out and lose unsent edits?" })
    .getByRole("button", { name: "Sign out anyway" })
    .click();
  await expect(page).toHaveURL("/");
}

test("signing out removes kept edits", async ({ page }, info) => {
  const path = await createPage(page, "Removed on sign-out");
  await typeUnsent(page, path, " Not for the next person.");
  await signOutAnyway(page, info.project.name);
  await expect.poll(() => keptRecords(page)).toBe(0);
});

test("signing out asks only once if the device keeps no edits", async ({
  page,
}, info) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", { value: undefined }),
  );
  await page.goto(await createPage(page, "Never on the device"));
  await expect(body(page)).toBeEditable();
  await page.route(COMMITS, (route) => route.abort());
  await body(page).focus();
  await page.keyboard.insertText("Given up.");
  await expect(status(page)).toContainText("Offline");
  const asked = recordLeavePrompts(page);
  await signOutAnyway(page, info.project.name);
  expect(asked).toEqual([]);
});

test("an expired session keeps the edits for when the same account signs in", async ({
  browser,
  context,
  page,
}, info) => {
  const path = await createPage(page, "Kept through expiry");
  await typeUnsent(page, path, " Typed before expiry.");
  const asked = recordLeavePrompts(page);
  await context.clearCookies();
  await page.reload();
  await expect(page).toHaveURL(/\/auth\/sign-in/);
  expect(await keptRecords(page)).toBe(1);

  const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
    .origin;
  const signIn = await page.request.post("/api/auth/sign-in/email", {
    data: { email: browserFixture.email, password: browserFixture.password },
    headers: { Origin: origin },
  });
  expect(signIn.ok(), await signIn.text()).toBe(true);
  await page.unroute(COMMITS);
  await page.goto(path);
  await expect(body(page)).toHaveText("Saved first. Typed before expiry.");
  await expect(status(page)).toContainText("Saved");
  expect(asked).toEqual([]);
  expect(await savedText(browser, context, path)).toBe(
    "Saved first. Typed before expiry.",
  );
});

test("restored edits that can never be saved can be copied or discarded", async ({
  page,
}) => {
  const path = await createPage(page, "Refused after a reload");
  await typeUnsent(page, path, " Refused.");
  await page.unroute(COMMITS);
  await refuseSaves(page);

  await page.reload();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("could not be saved");
  // Behind the dialog the note has no role, but it can be seen.
  await expect(page.getByText("Saved first. Refused.")).toBeVisible();
  await dialog
    .getByRole("button", { name: "Discard unsaved edits and reopen" })
    .click();
  await expect(body(page)).toHaveText("Saved first.");
  await expect.poll(() => keptRecords(page)).toBe(0);
});

test("edits of a note are saved after a restart, even if nobody opens it", async ({
  browser,
  context,
  page,
}) => {
  const path = await createPage(page, "Never opened again");
  await typeUnsent(page, path, " Sent from elsewhere.");
  await page.close();

  const other = await context.newPage();
  await other.goto("/pages");
  await expect.poll(() => keptRecords(other)).toBe(0);
  expect(await savedText(browser, context, path)).toBe(
    "Saved first. Sent from elsewhere.",
  );
});
