import type { Browser, BrowserContext, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { createNote, writeToDocument } from "~/testing/browser/document-writer";
import {
  expect,
  refuseSaves,
  requests,
  test,
} from "~/testing/browser/fixtures";
import { pageText, saveStatus, selectedText } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const COMMITS = requests.saves;
const body = (page: Page) => pageText(page);
const status = (page: Page) => saveStatus(page);

async function createPage(page: Page, title: string) {
  const response = await page.request.post("/api/trpc/tree.createPage", {
    data: { json: { destination: { parent_node_id: null }, title } },
    headers: { "x-workspace-id": browserFixture.workspaces.owner },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { id } = (await response.json()).result.data.json.page;
  return `${home}/pages/${id}`;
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

/**
 * Open a page, then type while no save can reach the server. Returns once the
 * first save has failed, so that none starts while the test leaves the page.
 */
async function typeUnsent(page: Page, path: string, text: string) {
  await page.goto(path);
  await expect(body(page)).toBeEditable();
  await body(page).focus();
  await page.keyboard.insertText("Saved first.");
  await expect(status(page)).toContainText("Saved");
  await page.route(COMMITS, (route) => route.abort());
  await page.keyboard.insertText(text);
  await expect(status(page)).toContainText("Offline");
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

/**
 * Let a tab look open after it closed, until this is called. A browser does
 * that by itself for a moment, if the tab is busy when it closes.
 */
async function keepLookingOpen(context: BrowserContext) {
  const keeper = await context.newPage();
  await keeper.route("**/keeper", (route) =>
    route.fulfill({ body: "<title>Keeper</title>", contentType: "text/html" }),
  );
  await keeper.goto("/keeper");
  // The browser gives a tab's lock to the next one that asks for it.
  await keeper.evaluate(async () => {
    const { held = [] } = await navigator.locks.query();
    for (const { name } of held)
      if (name)
        void navigator.locks.request(
          name,
          () =>
            new Promise((release) =>
              addEventListener("release", release, { once: true }),
            ),
        );
  });
  return {
    /** Wait until another tab has noticed it, then let go. */
    async close() {
      await expect
        .poll(() =>
          keeper.evaluate(async () => {
            const { pending = [] } = await navigator.locks.query();
            return pending.length;
          }),
        )
        .toBeGreaterThan(0);
      await keeper.evaluate(() => dispatchEvent(new Event("release")));
    },
  };
}

test("edits of a tab that is still closing come to the next one", {
  tag: "@computer",
}, async ({ browser, context, page }) => {
  const path = await createPage(page, "Slow to close");
  await typeUnsent(page, path, " Last words.");
  const closing = await keepLookingOpen(context);
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(path);
  await expect(body(reopened)).toHaveText("Saved first.");
  await closing.close();
  await expect(body(reopened)).toHaveText("Saved first. Last words.");
  await expect(status(reopened)).toContainText("Saved");
  await expect.poll(() => keptRecords(reopened)).toBe(0);
  expect(await savedText(browser, context, path)).toBe(
    "Saved first. Last words.",
  );
});

test("what a tab kept offline shows in the tab beside it when it closes", {
  tag: "@computer",
}, async ({ browser, context, page }) => {
  const path = await createPage(page, "Beside each other");
  const [writing, beside] = [page, await context.newPage()];
  await writing.goto(path);
  await expect(body(writing)).toBeEditable();
  await body(writing).focus();
  await writing.keyboard.insertText("Saved first.");
  await beside.goto(path);
  await expect(body(beside)).toHaveText("Saved first.");
  await expect(status(writing)).toContainText("Saved");

  await context.setOffline(true);
  await writing.keyboard.insertText(" Typed offline.");
  await expect(status(writing)).toContainText("Offline");
  await expect.poll(() => keptRecords(writing)).toBe(1);
  await writing.close();
  await context.setOffline(false);
  await expect(body(beside)).toHaveText("Saved first. Typed offline.");
  await expect(status(beside)).toContainText("Saved");
  await expect.poll(() => keptRecords(beside)).toBe(0);
  expect(await savedText(browser, context, path)).toBe(
    "Saved first. Typed offline.",
  );
});

test("two tabs restoring the same edits save one copy", {
  tag: "@computer",
}, async ({ browser, context, page }) => {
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

test(
  "signing out removes kept edits",
  { tag: "@computer" },
  async ({ page }, info) => {
    const path = await createPage(page, "Removed on sign-out");
    await typeUnsent(page, path, " Not for the next person.");
    await signOutAnyway(page, info.project.name);
    await expect.poll(() => keptRecords(page)).toBe(0);
  },
);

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

test(
  "an expired session keeps the edits for when the same account signs in",
  { tag: "@computer" },
  async ({ browser, context, page }, info) => {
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
  },
);

test("restored edits that can never be saved can be copied or discarded", {
  tag: "@computer",
}, async ({ page }) => {
  const path = await createPage(page, "Refused after a reload");
  await typeUnsent(page, path, " Refused.");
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

test("a closed tab's edits that cannot be merged can be read, copied and discarded", {
  tag: "@computer",
}, async ({ context, page }) => {
  const { documentId, url } = await createNote(page, "Guest list");
  const changeTable = (...rows: string[][]) =>
    writeToDocument(page.request, documentId, ([block]) => {
      if (!block) throw new Error("Missing block");
      const content = {
        rows: rows.map((row) => ({
          cells: row.map((text) => ({
            content: text,
            type: "tableCell" as const,
          })),
        })),
        type: "tableContent" as const,
      };
      return [
        { data: { content, type: "table" }, id: block.id, type: "update" },
      ];
    });
  await changeTable(["Name", "City"], ["Ann", "Rome"], ["Bob", "Oslo"]);
  await writeToDocument(page.request, documentId, ([block]) => [
    {
      afterId: block?.id ?? null,
      block: { content: "", id: crypto.randomUUID(), type: "paragraph" },
      parentId: null,
      type: "insert",
    },
  ]);

  await page.goto(url);
  await expect(body(page)).toBeEditable();
  await page.route(COMMITS, (route) => route.abort());
  await body(page).locator("td, th").nth(2).click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" Lee from work");
  await body(page).locator("p").last().click();
  await page.keyboard.insertText("Ask everyone about allergies.");
  await expect(body(page)).toContainText("Ask everyone about allergies.");
  await expect.poll(() => keptRecords(page)).toBe(1);
  // The device keeps each step. Wait for the last one.
  await expect(status(page)).toContainText("Offline");
  await page.close();

  const reopened = await context.newPage();
  await changeTable(["Name", "City"], ["Bob", "Oslo"]);
  await reopened.goto(url);
  const dialog = reopened.getByRole("alertdialog");
  await expect(dialog).toContainText("Editing paused");
  await dialog.getByRole("button", { name: "Review my edits first" }).click();
  const cells = body(reopened).locator("td, th");
  await expect(cells).toHaveText([
    "Name",
    "City",
    "Ann Lee from work",
    "Rome",
    "Bob",
    "Oslo",
  ]);
  await expect(body(reopened)).toContainText("Ask everyone about allergies.");
  await expect(body(reopened)).toHaveAttribute("contenteditable", "false");
  // What the browser copies in a note that can't be edited.
  await body(reopened).evaluate((element) =>
    getSelection()?.selectAllChildren(element),
  );
  expect(await selectedText(reopened)).toContain("Ann Lee from work");
  expect(await selectedText(reopened)).toContain(
    "Ask everyone about allergies.",
  );

  await reopened
    .locator("header")
    .getByRole("button", { exact: true, name: "Editing paused" })
    .click();
  await dialog
    .getByRole("button", { name: "Discard unsaved edits and reopen" })
    .click();
  await expect(cells).toHaveText(["Name", "City", "Bob", "Oslo"]);
  await expect.poll(() => keptRecords(reopened)).toBe(0);
  await cells.nth(3).click();
  await reopened.keyboard.press("End");
  await reopened.keyboard.insertText(", Norway");
  await expect(cells.nth(3)).toHaveText("Oslo, Norway");
  await expect(status(reopened)).toContainText("Saved");
});

test("edits of a note are saved after a restart, even if nobody opens it", {
  tag: "@computer",
}, async ({ browser, context, page }) => {
  const path = await createPage(page, "Never opened again");
  await typeUnsent(page, path, " Sent from elsewhere.");
  await page.close();

  const other = await context.newPage();
  await other.goto(`${home}/pages`);
  await expect.poll(() => keptRecords(other)).toBe(0);
  expect(await savedText(browser, context, path)).toBe(
    "Saved first. Sent from elsewhere.",
  );
});
