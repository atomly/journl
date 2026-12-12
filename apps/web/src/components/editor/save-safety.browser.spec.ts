import { readFile } from "node:fs/promises";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import { expect, selectJournalView, test } from "~/testing/browser/fixtures";

test.describe("document editor", () => {
  const editorSelector = ".better-editor-tiptap";
  test("a failed page save retains title and writing across navigation and retries", async ({
    page,
  }, info) => {
    const path = `/pages/${fixtureId(25)}`;
    await page.goto(path);
    await page.route("**/api/trpc/*pageCollaboration.commit**", (route) =>
      route.abort(),
    );
    await page.route("**/api/trpc/*pages.updateTitle**", (route) =>
      route.abort(),
    );
    const editor = page.locator(editorSelector).first();
    await editor.fill(
      `Page draft kept after a network failure ${info.project.name}-document`,
    );
    const title = page.getByPlaceholder("New page");
    const draftTitle = `Title kept after a network failure ${info.project.name}-document`;
    await title.fill(draftTitle);
    await expect(page.locator("[data-save-status]")).toContainText(
      /Collaboration paused|Couldn’t save/,
    );
    await expect(editor).toContainText("Page draft kept");
    await title.blur();
    if (info.project.name === "mobile-webkit")
      await page
        .getByRole("button", { exact: true, name: "Toggle Sidebar" })
        .first()
        .click();
    await page.locator('a[href="/journal"]').first().click();
    await expect(page).toHaveURL(/\/journal$/);
    await expect(page.locator("[data-save-status]")).toContainText(
      /Collaboration paused|Couldn’t save/,
    );
    await expect(page.locator("[data-save-notice]")).toBeVisible();
    await page.goBack();
    await expect(editor).toContainText("Page draft kept");
    await expect(title).toHaveValue(draftTitle);
    await expect(page.locator("[data-save-status]")).toContainText(
      /Collaboration paused|Couldn’t save/,
    );
    if (
      await page
        .getByRole("dialog", { exact: true, name: "Notebook navigation" })
        .isVisible()
    )
      await page.keyboard.press("Escape");
    await page
      .getByRole("button", { exact: true, name: "Review changes" })
      .click();
    const retry = page.getByRole("button", { exact: true, name: "Retry save" });
    await expect(retry).toBeVisible();
    await page.unroute("**/api/trpc/*pageCollaboration.commit**");
    await page.unroute("**/api/trpc/*pages.updateTitle**");
    await retry.click();
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    await page.reload();
    await expect(editor).toContainText("Page draft kept");
    await expect(title).toHaveValue(draftTitle);
  });

  test("failed writing survives Account Settings and Subscription layout navigation", async ({
    page,
  }, info) => {
    await page.goto(`/pages/${fixtureId(25)}`);
    await page.route("**/api/trpc/*pageCollaboration.commit**", (route) =>
      route.abort(),
    );
    const editor = page.locator(editorSelector).first();
    const writing = `Across account layouts ${info.project.name}-document`;
    await editor.fill(writing);
    await expect(page.locator("[data-save-status]")).toContainText(
      "Collaboration paused",
    );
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
    await expect(page.locator("[data-save-status]")).toContainText(
      "Collaboration paused",
    );
    await page.goBack();
    await expect(editor).toContainText(writing);
    // The subscription link is an actual application navigation across layouts.
    await openAccountMenu();
    await page
      .getByRole("menuitem", { exact: true, name: "Subscription" })
      .click();
    await expect(page).toHaveURL(/\/subscription/);
    await expect(page.locator("[data-save-status]")).toContainText(
      "Collaboration paused",
    );
    await page.goBack();
    await expect(editor).toContainText(writing);
    if (
      await page
        .getByRole("dialog", { exact: true, name: "Notebook navigation" })
        .isVisible()
    )
      await page.keyboard.press("Escape");
    await page.unroute("**/api/trpc/*pageCollaboration.commit**");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    await page.reload();
    await expect(editor).toContainText(writing);
  });

  test("a stale page title can load the saved title without replacing collaborative writing", async ({
    page,
    context,
  }, info) => {
    const path = `/pages/${fixtureId(26)}`;
    const winningTitle = `Winning page title ${info.project.name} ${Date.now()}`;
    await page.goto(path);
    const other = await context.newPage();
    try {
      await other.goto(path);
      const winner = other.locator(editorSelector).first();
      const stale = page.locator(editorSelector).first();
      await expect(stale).toBeVisible();
      await expect(winner).toBeVisible();
      await other.getByPlaceholder("New page").fill(winningTitle);
      const response = other.waitForResponse(
        (res) => res.url().includes("pageCollaboration.commit") && res.ok(),
      );
      await winner.fill(
        `Newer writing from another tab ${info.project.name}-document`,
      );
      await response;
      await expect(other.locator("[data-save-status]")).toContainText("Saved");
      await stale.fill("Keep my conflicting local writing");
      await page.getByPlaceholder("New page").fill("Conflicting local title");
      await expect(page.locator("[data-save-status]")).toContainText(
        "Couldn’t save",
      );
      await page
        .getByRole("button", { exact: true, name: "Review changes" })
        .click();
      await expect(page.getByRole("dialog")).toContainText(
        "newer version was saved elsewhere",
      );
      await expect(stale).toContainText("Keep my conflicting");
      await page
        .getByRole("button", {
          exact: true,
          name: "Keep both and load saved",
        })
        .click();
      await expect(stale).toContainText("Keep my conflicting local writing");
      await expect(page.getByPlaceholder("New page")).toHaveValue(winningTitle);
      await expect(page.locator("[data-save-status]")).toContainText(
        "1 kept draft in this tab",
      );
      const download = page.waitForEvent("download");
      await page
        .getByRole("button", { exact: true, name: "Download kept draft" })
        .click();
      const backup = await download;
      expect(backup.suggestedFilename()).toMatch(/draft.*\.json$/);
      const backupPath = info.outputPath("kept-draft.json");
      await backup.saveAs(backupPath);
      const payload = JSON.parse(await readFile(backupPath as string, "utf8"));
      expect(payload).toMatchObject({ format: "journl-draft", version: 1 });
      await expect(winner).toContainText("Keep my conflicting local writing");
      expect(payload.title).toBe("Conflicting local title");
    } finally {
      await other.close();
    }
  });

  test("a journal draft survives virtualized row unmounts while its save fails", async ({
    page,
  }, info) => {
    await page.goto("/journal");
    await selectJournalView(page, "Timeline");
    await page.route("**/api/trpc/*journalCollaboration.commit**", (route) =>
      route.abort(),
    );
    const today = page.locator('[data-item-index="0"]');
    const editor = today.locator(editorSelector).first();
    const draftText = `Journal draft survives virtualized unmount ${info.project.name} ${crypto.randomUUID()}`;
    // Switching to Timeline can restore a cached, read-only row during sync.
    await expect(editor).toHaveAttribute("contenteditable", "true");
    await editor.fill(draftText);
    const entryPath = await today
      .getByRole("link", { exact: true, name: "Today" })
      .getAttribute("href");
    if (!entryPath) throw new Error("Missing journal entry link");
    const scroller = page
      .locator("div.overflow-auto")
      .filter({ has: page.locator("[data-viewport-type]") });
    await expect(page.locator("[data-save-status]")).toContainText(
      "Collaboration paused",
    );
    await scroller.evaluate((element) => {
      element.scrollTop = 3500;
    });
    await expect(today).toHaveCount(0);
    await expect(
      page
        .locator("[data-save-notice]")
        .getByRole("link", { name: "Open document" }),
    ).toHaveAttribute("href", entryPath);
    await scroller.evaluate((element) => {
      element.scrollTop = 0;
    });
    await expect(editor).toContainText(draftText);
    await page.unroute("**/api/trpc/*journalCollaboration.commit**");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    await page.goto(entryPath);
    await expect(page.locator(editorSelector).first()).toContainText(draftText);
  });

  test("retry reconciles a committed page save after its response is lost", async ({
    page,
  }, info) => {
    // Let the browser issue the real mutation. Drop its response after the
    // entire body arrives, so a separate test-client socket cannot fail the write.
    await page.addInitScript(() => {
      const fetchResponse = window.fetch.bind(window);
      let lostResponse = false;
      window.fetch = async (input, init) => {
        const response = await fetchResponse(input, init);
        if (
          !lostResponse &&
          response.ok &&
          new URL(response.url).pathname.includes("pageCollaboration.commit")
        ) {
          lostResponse = true;
          await response.arrayBuffer();
          throw new TypeError("The page save response was lost");
        }
        return response;
      };
    });
    const writeIds: string[] = [];
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        new URL(request.url()).pathname.includes("pageCollaboration.commit")
      ) {
        const names =
          new URL(request.url()).pathname.split("/").pop()?.split(",") ?? [];
        writeIds.push(
          request.postDataJSON()[names.indexOf("pageCollaboration.commit")].json
            .id,
        );
      }
    });
    await page.goto(`/pages/${fixtureId(27)}`);
    const editor = page.locator(editorSelector).first();
    const writing = `Committed writing with a lost response ${info.project.name} ${crypto.randomUUID()}`;
    await editor.fill(writing);
    await expect.poll(() => writeIds.length).toBeGreaterThanOrEqual(2);
    expect(writeIds[1]).toBe(writeIds[0]);
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    await page.reload();
    await expect(editor).toContainText(writing);
  });

  test("two tabs merge the first edits to an empty journal date", async ({
    page,
    context,
  }, info) => {
    const path = `/journal/2099-10-${info.project.name === "desktop-chromium" ? "18" : "19"}`;
    const other = await context.newPage();
    try {
      const tabs = [page, other];
      const editors = tabs.map((tab) => tab.locator(editorSelector).first());
      await Promise.all(tabs.map((tab) => tab.goto(path)));
      await Promise.all(editors.map((editor) => expect(editor).toBeEditable()));
      await Promise.all(
        editors.map((editor, index) => editor.press(index === 0 ? "A" : "B")),
      );
      for (const editor of editors)
        await expect
          .poll(async () =>
            [...(await editor.innerText()).trim()].sort().join(""),
          )
          .toBe("AB");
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
    await page.route(
      "**/api/trpc/*journalCollaboration.commit**",
      async (route) => {
        started();
        await proceed;
        await route.continue();
      },
    );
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
    await expect(page.locator("[data-save-notice]")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("journal-saving.png") });
    release();
    await expect(status).toContainText("Saved");
    await page.unroute("**/api/trpc/*journalCollaboration.commit**");
    await page.screenshot({ path: info.outputPath("journal-saved.png") });
    await editor.press("ControlOrMeta+End");
    await page.keyboard.insertText(" Last edit before disconnect.");
    await context.setOffline(true);
    await expect(editor).toHaveAttribute("contenteditable", "false");
    const notice = page.locator("[data-save-notice]");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("Offline");
    await editor.blur();

    await scroller.evaluate((element) => {
      element.scrollTop = 0;
    });
    await editor.getByText(/^Paragraph 1:/).scrollIntoViewIfNeeded();
    await expect(editor.getByText(/^Paragraph 1:/)).toBeInViewport();
    await expect(notice).toBeInViewport();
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
    await expect(notice).toBeInViewport();
    await page.screenshot({
      path: info.outputPath("journal-failed-at-bottom.png"),
    });
    // Restoring the browser connection triggers the real online event.
    await context.setOffline(false);
    await expect(notice).toHaveCount(0);
    await expect(status).toContainText("Saved");
    await page.reload();
    await expect(editor).toContainText("Paragraph 60:");
    await expect(editor).toContainText("Last edit before disconnect.");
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
    await page.route(
      "**/api/trpc/*pageCollaboration.commit**",
      async (route) => {
        requests++;
        if (requests === 1) {
          started();
          await proceed;
        }
        await route.continue();
      },
    );
    await editor.fill(`First batch ${info.project.name}-document`);
    await saving;
    const body = `Writing added while the first save is pending ${info.project.name}-document`;
    const title = `Title queued during a save ${info.project.name}-document`;
    await editor.fill(body);
    await page.getByPlaceholder("New page").fill(title);
    if (info.project.name === "mobile-webkit")
      await page
        .getByRole("button", { exact: true, name: "Toggle Sidebar" })
        .first()
        .click();
    await page.locator('a[href="/journal"]').first().click();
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

  test("offline writing survives reconnect and protects navigation until saved", async ({
    page,
    context,
  }, info) => {
    await page.goto(`/pages/${fixtureId(27)}`);
    const editor = page.locator(editorSelector).first();
    await expect(editor).toBeVisible();
    const writing = `Writing before disconnection ${info.project.name}-document`;
    await editor.fill(writing);
    await context.setOffline(true);
    await expect(editor).toHaveAttribute("contenteditable", "false");
    await expect(page.locator("[data-save-notice]")).toContainText("Offline");
    const unloadPrevented = () =>
      page.evaluate(() => {
        const event = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      });
    expect(await unloadPrevented()).toBe(true);
    await expect(editor).toContainText(writing);
    await context.setOffline(false);
    await expect(page.locator("[data-save-status]")).toContainText("Saved");
    expect(await unloadPrevented()).toBe(false);
    await page.reload();
    await expect(editor).toContainText(writing);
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
  await scroller.evaluate((element) => {
    element.scrollTop = 3500;
  });
  await expect(today).toHaveCount(0);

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
  await page.route("**/api/trpc/*journalCollaboration.sync*", async (route) => {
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
    await expect(editor).toHaveAttribute("contenteditable", "false");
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
