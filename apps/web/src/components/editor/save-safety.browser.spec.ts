import type { Locator } from "@playwright/test";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import { expect, selectJournalView, test } from "~/testing/browser/fixtures";

/**
 * Scroll down the journal until a row leaves the page.
 *
 * The journal shows two rows before it measures the rest, so for a moment it is
 * too short to scroll this far, and the browser stops early. Scroll again until
 * the row is gone.
 */
async function scrollUntilUnmounted(scroller: Locator, row: Locator) {
  await expect(async () => {
    await scroller.evaluate((element) => {
      element.scrollTop = 3500;
    });
    await expect(row).toHaveCount(0, { timeout: 1000 });
  }).toPass({ intervals: [100], timeout: 15_000 });
}

test.describe("document editor", () => {
  const editorSelector = ".better-editor-tiptap";
  test("a failed page save retains title and writing across navigation and retries", async ({
    page,
  }, info) => {
    const path = `/pages/${fixtureId(25)}`;
    await page.goto(path);
    await page.route("**/api/trpc/*document.commit**", (route) =>
      route.abort(),
    );
    await page.route("**/api/trpc/*pages.updateTitle**", (route) =>
      route.abort(),
    );
    const editor = page.locator(editorSelector).first();
    await editor.fill(
      `Page edit kept after a network failure ${info.project.name}-${info.repeatEachIndex}-document`,
    );
    const title = page.getByPlaceholder("New page");
    const unsavedTitle = `Title kept after a network failure ${info.project.name}-${info.repeatEachIndex}-document`;
    await title.fill(unsavedTitle);
    await expect(page.locator("[data-save-status]")).toContainText(
      /Offline|The title was not saved/,
    );
    await expect(editor).toContainText("Page edit kept");
    await title.blur();
    if (info.project.name === "mobile-webkit")
      await page
        .getByRole("button", { exact: true, name: "Toggle Sidebar" })
        .first()
        .click();
    await page
      .locator(`a[href="/w/${browserFixture.owner}/journal"]`)
      .first()
      .click();
    await expect(page).toHaveURL(/\/journal$/);
    await expect(page.locator("[data-save-status]")).toContainText(
      /Offline|The title was not saved/,
    );
    await page.goBack();
    await expect(editor).toContainText("Page edit kept");
    await expect(title).toHaveValue(unsavedTitle);
    await expect(page.locator("[data-save-status]")).toContainText(
      /Offline|The title was not saved/,
    );
    if (
      await page
        .getByRole("dialog", { exact: true, name: "Notebook navigation" })
        .isVisible()
    )
      await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Title not saved" }).click();
    const retry = page.getByRole("button", { exact: true, name: "Try again" });
    await expect(retry).toBeVisible();
    await page.unroute("**/api/trpc/*document.commit**");
    await page.unroute("**/api/trpc/*pages.updateTitle**");
    await retry.click();
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    await page.reload();
    await expect(editor).toContainText("Page edit kept");
    await expect(title).toHaveValue(unsavedTitle);
  });

  test("failed writing survives Account Settings and Subscription layout navigation", async ({
    page,
  }, info) => {
    await page.goto(`/pages/${fixtureId(25)}`);
    await page.route("**/api/trpc/*document.commit**", (route) =>
      route.abort(),
    );
    const editor = page.locator(editorSelector).first();
    const writing = `Across account layouts ${info.project.name}-${info.repeatEachIndex}-document`;
    await editor.fill(writing);
    await expect(page.locator("[data-save-status]")).toContainText("Offline");
    const openAccountMenu = async () => {
      if (info.project.name === "mobile-webkit") {
        await editor.blur();
        await page.locator("[data-app-container]").evaluate((container) => {
          container.scrollTop = 0;
        });
        const toggle = page
          .locator("header[data-hidden]")
          .getByRole("button", { exact: true, name: "Toggle Sidebar" });
        await expect(toggle).toBeInViewport();
        await toggle.click();
      }
      await page
        .locator('[data-sidebar="footer"] button[aria-haspopup="menu"]')
        .click();
    };
    await openAccountMenu();
    await page.getByRole("menuitem", { exact: true, name: "Settings" }).click();
    await expect(page).toHaveURL(/\/account\/settings$/);
    await expect(page.locator("[data-save-status]")).toContainText("Offline");
    await page.goBack();
    await expect(editor).toContainText(writing);
    // The subscription link is an actual application navigation across layouts.
    await openAccountMenu();
    await page
      .getByRole("menuitem", { exact: true, name: "Subscription" })
      .click();
    await expect(page).toHaveURL(/\/subscription/);
    await expect(page.locator("[data-save-status]")).toContainText("Offline");
    await page.goBack();
    await expect(editor).toContainText(writing);
    if (
      await page
        .getByRole("dialog", { exact: true, name: "Notebook navigation" })
        .isVisible()
    )
      await page.keyboard.press("Escape");
    await page.unroute("**/api/trpc/*document.commit**");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    await page.reload();
    await expect(editor).toContainText(writing);
  });

  test("a stale page title merges with a rename from another tab, without asking", async ({
    page,
    context,
  }, info) => {
    const path = `/pages/${fixtureId(26)}`;
    const stamp = `${info.project.name} ${Date.now()}`;
    const start = `Title ${stamp}`;
    const other = await context.newPage();
    try {
      // Start from a known title. Other runs share this page.
      await other.goto(path);
      const otherTitle = other.getByPlaceholder("New page");
      await otherTitle.fill(start);
      // A connected tab shows the rename as it happens. This one misses it.
      await page.route("**/api/collaboration/events?*", (route) =>
        route.abort(),
      );
      const title = page.getByPlaceholder("New page");
      await expect(async () => {
        await page.goto(path);
        await expect(title).toHaveValue(start, { timeout: 2_000 });
      }).toPass();
      const winner = other.locator(editorSelector).first();
      const stale = page.locator(editorSelector).first();
      await expect(stale).toBeVisible();
      await expect(winner).toBeVisible();

      await otherTitle.fill(`${start} renamed`);
      const response = other.waitForResponse(
        (res) => res.url().includes("document.commit") && res.ok(),
      );
      // The other tab writes at the start, away from the end where this tab
      // types. Edits made at one spot by two tabs merge in either order.
      await winner.press("ControlOrMeta+Home");
      await other.keyboard.insertText(
        `Newer writing from another tab ${stamp} `,
      );
      await response;
      await expect(other.locator("[data-save-status]")).toContainText("Saved");

      // This tab adds a sentence, and renames the page its own way.
      const localWriting = `Keep my local writing ${stamp}`;
      await stale.locator("p").last().click();
      await stale
        .locator("p")
        .last()
        .evaluate((element) => {
          window.getSelection()?.collapse(element, element.childNodes.length);
        });
      await page.keyboard.type(` ${localWriting}`);
      await title.fill(`Local ${start}`);

      // Like the writing, both renames stay.
      const merged = `Local ${start} renamed`;
      await expect(title).toHaveValue(merged);
      await expect(page.locator("[data-save-status]")).toContainText("Saved");
      await expect(otherTitle).toHaveValue(merged);
      await expect(stale).toContainText(localWriting);
      await expect(winner).toContainText(
        `Newer writing from another tab ${stamp}`,
      );
      await expect(winner).toContainText(localWriting);
    } finally {
      await other.close();
    }
  });

  test("journal edits survive virtualized row unmounts while its save fails", async ({
    page,
  }, info) => {
    await page.goto("/journal");
    await selectJournalView(page, "Timeline");
    await page.route("**/api/trpc/*document.commit**", (route) =>
      route.abort(),
    );
    const today = page.locator('[data-item-index="0"]');
    const editor = today.locator(editorSelector).first();
    const unsavedText = `Journal edit survives virtualized unmount ${info.project.name} ${crypto.randomUUID()}`;
    // Switching to Timeline can restore a cached, read-only row during sync.
    await expect(editor).toHaveAttribute("contenteditable", "true");
    await editor.fill(unsavedText);
    const entryPath = await today
      .getByRole("link", { exact: true, name: "Today" })
      .getAttribute("href");
    if (!entryPath) throw new Error("Missing journal entry link");
    const scroller = page
      .locator("div.overflow-auto")
      .filter({ has: page.locator("[data-viewport-type]") });
    await expect(page.locator("[data-save-status]")).toContainText("Offline");
    await scrollUntilUnmounted(scroller, today);
    await page
      .locator("header")
      .getByRole("button", { name: "Offline" })
      .click();
    await expect(
      page.getByRole("link", { name: "Open document" }),
    ).toHaveAttribute("href", entryPath);
    await page.keyboard.press("Escape");
    await scroller.evaluate((element) => {
      element.scrollTop = 0;
    });
    await expect(editor).toContainText(unsavedText);
    await page.unroute("**/api/trpc/*document.commit**");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    await page.goto(entryPath);
    await expect(page.locator(editorSelector).first()).toContainText(
      unsavedText,
    );
  });

  test("two tabs merge the first edits to an empty journal date", async ({
    page,
    context,
  }, info) => {
    const path = `/journal/${2099 + info.repeatEachIndex}-10-${info.project.name === "desktop-chromium" ? "18" : "19"}`;
    const other = await context.newPage();
    try {
      const tabs = [page, other];
      const editors = tabs.map((tab) => tab.locator(editorSelector).first());
      await Promise.all(tabs.map((tab) => tab.goto(path)));
      await Promise.all(editors.map((editor) => expect(editor).toBeEditable()));
      await Promise.all(editors.map((editor) => expect(editor).toHaveText("")));
      await Promise.all(
        editors.map((editor, index) => editor.press(index === 0 ? "A" : "B")),
      );
      for (const editor of editors)
        await expect
          .poll(async () =>
            [...(await editor.innerText()).trim()].sort().join(""),
          )
          .toBe("AB");
      await Promise.all(
        tabs.map((tab) =>
          expect(tab.locator("[data-save-status]")).toContainText("Saved"),
        ),
      );
      await page.reload();
      await expect(page.locator(editorSelector).first()).toHaveText(
        /^(AB|BA)$/,
      );
    } finally {
      await other.close();
    }
  });

  test("journal autosave uses the header and failures remain visible through a long document", async ({
    page,
    context,
  }, info) => {
    await page.goto(`/journal/${browserFixture.longJournalDate}`);
    const editor = page.locator(editorSelector).first();
    await expect(editor).toBeVisible();
    const status = page.locator("[data-save-status]");
    await expect(page.locator("header [data-save-status]")).toBeVisible();
    const scroller = page.locator("div.overflow-auto").filter({ has: editor });
    let release!: () => void;
    let started!: () => void;
    const startedSaving = new Promise<void>((resolve) => {
      started = resolve;
    });
    const proceed = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/trpc/*document.commit**", async (route) => {
      started();
      await proceed;
      await route.continue();
    });
    await expect(editor).toContainText("Paragraph 60:");
    const firstParagraph = editor.getByText(/^Paragraph 1:/);
    await firstParagraph.click();
    await page.keyboard.insertText(
      ` Saved edit ${info.project.name}-document.`,
    );
    await expect(editor).toContainText("Paragraph 60:");
    await expect
      .poll(() => editor.locator("[data-better-editor-block]").count())
      .toBeGreaterThanOrEqual(60);
    expect(
      await scroller.evaluate(
        (element) => element.scrollHeight - element.clientHeight,
      ),
    ).toBeGreaterThan(1000);
    await editor.blur();
    await scroller.evaluate((element) => {
      element.scrollTop = 0;
    });
    await editor.getByText(/^Paragraph 1:/).scrollIntoViewIfNeeded();
    await expect(editor.getByText(/^Paragraph 1:/)).toBeInViewport();
    await expect(page.locator("header [data-save-status]")).toBeInViewport();
    await startedSaving;
    await expect(status).toContainText("Saving…");
    await page.screenshot({ path: info.outputPath("journal-saving.png") });
    release();
    await expect(status).toContainText("Saved");
    await page.unroute("**/api/trpc/*document.commit**");
    await page.screenshot({ path: info.outputPath("journal-saved.png") });
    await editor.press("ControlOrMeta+End");
    await page.keyboard.insertText(" Last edit before disconnect.");
    await context.setOffline(true);
    await expect(status).toContainText("Offline");
    // This device keeps the edits, so writing goes on.
    await expect(editor).toHaveAttribute("contenteditable", "true");
    await page.keyboard.insertText(" Written offline.");
    await editor.blur();

    await scroller.evaluate((element) => {
      element.scrollTop = 0;
    });
    await editor.getByText(/^Paragraph 1:/).scrollIntoViewIfNeeded();
    await expect(editor.getByText(/^Paragraph 1:/)).toBeInViewport();
    await expect(status).toBeInViewport();
    await page.screenshot({
      path: info.outputPath("journal-failed-at-top.png"),
    });
    await scroller.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    expect(
      await scroller.evaluate((element) => element.scrollTop),
    ).toBeGreaterThan(1000);
    await editor.getByText(/^Paragraph 60:/).scrollIntoViewIfNeeded();
    await expect(editor.getByText(/^Paragraph 60:/)).toBeInViewport();
    await expect(status).toBeInViewport();
    await page.screenshot({
      path: info.outputPath("journal-failed-at-bottom.png"),
    });
    // Restoring the browser connection triggers the real online event.
    await context.setOffline(false);
    await expect(status).toContainText("Saved");
    await page.reload();
    await expect(editor).toContainText("Paragraph 60:");
    await expect(editor).toContainText(
      "Last edit before disconnect. Written offline.",
    );
  });

  test("page navigation drains body and title edits queued during a real save", async ({
    page,
  }, info) => {
    const path = `/pages/${fixtureId(28)}`;
    await page.goto(path);
    const editor = page.locator(editorSelector).first();
    let release!: () => void;
    let started!: () => void;
    const saving = new Promise<void>((resolve) => {
      started = resolve;
    });
    const proceed = new Promise<void>((resolve) => {
      release = resolve;
    });
    let requests = 0;
    await page.route("**/api/trpc/*document.commit**", async (route) => {
      requests++;
      if (requests === 1) {
        started();
        await proceed;
      }
      await route.continue();
    });
    await editor.fill(
      `First batch ${info.project.name}-${info.repeatEachIndex}-document`,
    );
    await saving;
    const body = `Writing added while the first save is pending ${info.project.name}-${info.repeatEachIndex}-document`;
    const title = `Title queued during a save ${info.project.name}-${info.repeatEachIndex}-document`;
    await editor.fill(body);
    await page.getByPlaceholder("New page").fill(title);
    if (info.project.name === "mobile-webkit")
      await page
        .getByRole("button", { exact: true, name: "Toggle Sidebar" })
        .first()
        .click();
    await page
      .locator(`a[href="/w/${browserFixture.owner}/journal"]`)
      .first()
      .click();
    await expect(page).toHaveURL(/\/journal$/);
    release();
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    expect(requests).toBeGreaterThanOrEqual(2);
    await page.goto(path);
    await expect(editor).toContainText(body);
    await expect(page.getByPlaceholder("New page")).toHaveValue(title);
    await page.reload();
    await expect(editor).toContainText(body);
    await expect(page.getByPlaceholder("New page")).toHaveValue(title);
  });

  test("offline writing continues, is kept on the device without a leave prompt, and saves on reconnect", async ({
    page,
    context,
  }) => {
    await page.goto(`/pages/${fixtureId(27)}`);
    const editor = page.locator(editorSelector).first();
    await expect(editor).toBeVisible();
    const writing = `Writing before disconnection ${crypto.randomUUID()}`;
    // Otherwise a fast save leaves nothing unsaved before the connection drops.
    await page.route("**/api/trpc/*document.commit**", (route) =>
      route.abort(),
    );
    await editor.fill(writing);
    await context.setOffline(true);
    await expect(page.locator("header [data-save-status]")).toContainText(
      "Offline",
    );
    await expect(editor).toHaveAttribute("contenteditable", "true");
    await editor.press("ControlOrMeta+End");
    await page.keyboard.insertText(" and after it");
    const unloadPrevented = () =>
      page.evaluate(() => {
        const event = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      });
    // The edits come back after a reload, so leaving needs no prompt.
    await expect.poll(unloadPrevented).toBe(false);
    await expect(editor).toContainText(`${writing} and after it`);
    await page.unroute("**/api/trpc/*document.commit**");
    await context.setOffline(false);
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    expect(await unloadPrevented()).toBe(false);
    await page.reload();
    await expect(editor).toContainText(`${writing} and after it`);
  });
});

test("returning to a journal row shows its cached text while merging offscreen edits", async ({
  page,
  context,
}, info) => {
  await page.goto("/journal");
  await selectJournalView(page, "Timeline");
  const today = page.locator('[data-item-index="0"]');
  const editor = today.locator(".better-editor-tiptap").first();
  const initial = `Before scrolling ${crypto.randomUUID()}`;
  const remote = `Updated in another tab ${crypto.randomUUID()}`;
  await expect(editor).toHaveAttribute("contenteditable", "true");
  await editor.fill(initial);
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  const path = await today
    .getByRole("link", { exact: true, name: "Today" })
    .getAttribute("href");
  if (!path) throw new Error("Missing journal entry link");
  const scroller = page
    .locator("div.overflow-auto")
    .filter({ has: page.locator("[data-viewport-type]") });
  const rowHeight = await today.evaluate(
    (row) => row.getBoundingClientRect().height,
  );
  await scrollUntilUnmounted(scroller, today);

  const peer = await context.newPage();
  try {
    await peer.goto(path);
    const other = peer.getByRole("textbox", { name: "Document editor" });
    await expect(other).toHaveText(initial);
    await expect(other).toHaveAttribute("contenteditable", "true");
    await other.fill(remote);
    await expect(peer.locator("[data-save-status]")).toContainText("Saved");
  } finally {
    await peer.close();
  }

  let resume!: () => void;
  const waiting = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/api/trpc/*journal.open*", async (route) => {
    await waiting;
    await route.continue();
  });
  const headingOffset = () =>
    today
      .locator("[data-editor-heading]")
      .evaluate((heading) => heading.getBoundingClientRect().top);
  let pendingOffset: number;
  try {
    // Approaching the entry should restore it before it reaches the screen.
    await scroller.evaluate((element, height) => {
      element.scrollTop = height + element.clientHeight / 2;
    }, rowHeight);
    await expect(editor).toHaveText(initial);
    await expect(today).not.toBeInViewport();
    await scroller.evaluate((element) => {
      element.scrollTop = 0;
    });
    await expect(editor).toHaveText(initial);
    await expect(editor).toHaveAttribute("contenteditable", "true");
    await expect(editor).toBeInViewport();
    await expect(today.locator("[data-editor-skeleton-body]")).toHaveCount(0);
    if (info.project.name === "mobile-webkit")
      await expect(today.locator('[role="toolbar"]')).toBeVisible();
    pendingOffset = await headingOffset();
  } finally {
    resume();
  }
  await expect(editor).toHaveText(remote);
  await expect(editor).toHaveAttribute("contenteditable", "true");
  expect(await headingOffset()).toBeCloseTo(pendingOffset, 0);
});

test("a transient Journal open failure retries after reload", async ({
  page,
}, info) => {
  await page.goto(
    `/journal/${2082 + info.repeatEachIndex}-10-${info.project.name === "desktop-chromium" ? "18" : "19"}`,
  );
  const editor = page.locator(".better-editor-tiptap").first();
  const text = "Saved before the failed open";
  await editor.fill(text);
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  const open = "**/api/trpc/*journal.open*";
  await page.route(open, (route) => route.abort(), { times: 1 });
  const opening = page.waitForRequest(open);
  await page.reload();
  await opening;
  await expect(editor).toBeEditable();
  await expect(editor).toHaveText(text);
});
