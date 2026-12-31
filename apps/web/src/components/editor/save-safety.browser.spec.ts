import type { Locator } from "@playwright/test";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import {
  block,
  documentOf,
  openNote,
  saveBlocks,
} from "~/testing/browser/document-writer";
import {
  expect,
  expectSaved,
  journalEditor,
  requests,
  test,
} from "~/testing/browser/fixtures";
import {
  lines,
  pageText,
  placeCaretAtEnd,
  saveStatus,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

/**
 * Scroll down the journal until a row leaves the page.
 *
 * While its days load, the journal can be too short to scroll this far, and the
 * browser stops early. Scroll again until the row is gone.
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
  test("writing and a title that are not saved stay on other pages, and are saved later", {
    tag: "@computer",
  }, async ({ context, page }) => {
    const editor = await openNote(page, [block("paragraph", "Pack ")]);
    const title = page.getByPlaceholder("New page");
    const sidebar = page.locator('[data-slot="sidebar"]');
    await page.route(requests.saves, (route) => route.abort());
    await page.route(requests.renames, (route) => route.abort());
    await placeCaretAtEnd(lines(editor));
    await page.keyboard.type("the tent");
    await title.fill("Trip to Lisbon");
    const notSaved = page
      .locator("header")
      .getByRole("button", { exact: true, name: "Title not saved" });
    await expect(notSaved).toBeVisible();

    // Settings and the subscription have another layout than the journal.
    const openAccountPage = async (name: string) => {
      await sidebar
        .getByRole("button", { exact: true, name: "Account" })
        .click();
      await page.getByRole("menuitem", { exact: true, name }).click();
    };
    for (const [open, address] of [
      [
        () => sidebar.getByRole("link", { name: "Journal" }).first().click(),
        /\/journal$/,
      ],
      [() => openAccountPage("Settings"), /\/account\/settings$/],
      [() => openAccountPage("Subscription"), /\/subscription/],
    ] as const) {
      await open();
      await expect(page).toHaveURL(address);
      await expect(notSaved).toBeVisible();
      await page.goBack();
      await expect(lines(editor)).toHaveText("Pack the tent");
      await expect(title).toHaveValue("Trip to Lisbon");
    }

    await page.unroute(requests.renames);
    await notSaved.click();
    await page.getByRole("button", { exact: true, name: "Try again" }).click();
    await expect(notSaved).toHaveCount(0);

    // Writing goes on without a connection.
    await context.setOffline(true);
    await expect(saveStatus(page)).toContainText("Offline");
    await placeCaretAtEnd(lines(editor));
    await page.keyboard.type(" and maps");
    await page.unroute(requests.saves);
    await context.setOffline(false);
    await expectSaved(page);
    await page.reload();
    await expect(lines(editor)).toHaveText("Pack the tent and maps");
    await expect(title).toHaveValue("Trip to Lisbon");
  });

  test(
    "two tabs merge the first edits to an empty journal date",
    { tag: "@computer" },
    async ({ page, context }, info) => {
      const date = `${2099 + info.repeatEachIndex}-10-${info.project.name === "desktop-chromium" ? "18" : "19"}`;
      const other = await context.newPage();
      try {
        const tabs = [page, other];
        const editors = tabs.map((tab) => journalEditor(tab, date));
        await Promise.all(
          tabs.map((tab) => tab.goto(`${home}/journal/${date}`)),
        );
        await Promise.all(
          editors.map((editor) => expect(editor).toBeEditable()),
        );
        await Promise.all(
          editors.map((editor) => expect(editor).toHaveText("")),
        );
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
          tabs.map((tab) => expect(saveStatus(tab)).toContainText("Saved")),
        );
        await page.reload();
        await expect(journalEditor(page, date)).toHaveText(/^(AB|BA)$/);
      } finally {
        await other.close();
      }
    },
  );

  test(
    "page navigation drains body and title edits queued during a real save",
    { tag: "@computer" },
    async ({ page }, info) => {
      const path = `${home}/pages/${fixtureId(28)}`;
      await page.goto(path);
      const editor = pageText(page);
      let release!: () => void;
      let started!: () => void;
      const saving = new Promise<void>((resolve) => {
        started = resolve;
      });
      const proceed = new Promise<void>((resolve) => {
        release = resolve;
      });
      let saves = 0;
      await page.route(requests.saves, async (route) => {
        saves++;
        if (saves === 1) {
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
        .locator(`a[href="/w/${browserFixture.workspaces.owner}/journal"]`)
        .first()
        .click();
      await expect(page).toHaveURL(/\/journal$/);
      release();
      await expect(saveStatus(page)).toContainText("Saved");
      expect(saves).toBeGreaterThanOrEqual(2);
      // Leaving before the journal is there would load it over the next page.
      await expect(page.locator("[data-journal-day]").first()).toBeVisible();
      await page.goto(path);
      await expect(editor).toContainText(body);
      await expect(page.getByPlaceholder("New page")).toHaveValue(title);
      await page.reload();
      await expect(editor).toContainText(body);
      await expect(page.getByPlaceholder("New page")).toHaveValue(title);
    },
  );
});

test.describe("a day that scrolls out of view", () => {
  // The list keeps the rows next to the page, so it needs more than a few.
  test.use({ journalScroll: true });
  const scrolling = `/w/${browserFixture.workspaces.scrollOwner}`;

  test(
    "journal edits survive virtualized row unmounts while its save fails",
    { tag: "@computer" },
    async ({ page }, info) => {
      await page.goto(`${scrolling}/journal`);
      await page.route(requests.saves, (route) => route.abort());
      const today = page.getByRole("region").filter({ hasText: "· Today" });
      const editor = today.getByRole("textbox").first();
      const unsavedText = `Journal edit survives virtualized unmount ${info.project.name} ${crypto.randomUUID()}`;
      await expect(editor).toHaveAttribute("contenteditable", "true");
      await editor.fill(unsavedText);
      const scroller = page
        .locator("div.overflow-auto")
        .filter({ has: page.locator("[data-journal-list]") });
      await expect(saveStatus(page)).toContainText("Offline");
      await scrollUntilUnmounted(scroller, today);
      await page
        .locator("header")
        .getByRole("button", { name: "Offline" })
        .click();
      await expect(
        page.getByRole("link", { name: "Open document" }),
      ).toHaveAttribute("href", /\/journal\/\d{4}-\d{2}-\d{2}$/);
      await page.keyboard.press("Escape");
      await scroller.evaluate((element) => {
        element.scrollTop = 0;
      });
      await expect(editor).toContainText(unsavedText);
      await page.unroute(requests.saves);
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect(saveStatus(page)).toContainText("Saved");
      await page.reload();
      await expect(editor).toContainText(unsavedText);
    },
  );

  test("returning to a journal row shows its cached text while merging offscreen edits", {
    tag: "@computer",
  }, async ({ page }) => {
    await page.goto(`${scrolling}/journal`);
    const today = page.getByRole("region").filter({ hasText: "· Today" });
    const editor = today.getByRole("textbox").first();
    const initial = `Before scrolling ${crypto.randomUUID()}`;
    const remote = `Updated on another device ${crypto.randomUUID()}`;
    await expect(editor).toHaveAttribute("contenteditable", "true");
    await editor.fill(initial);
    await expect(saveStatus(page)).toContainText("Saved");
    const date = await today.getAttribute("data-journal-day");
    if (!date) throw new Error("Missing journal date");
    const documentId = await documentOf(page, date);
    const scroller = page
      .locator("div.overflow-auto")
      .filter({ has: page.locator("[data-journal-list]") });
    const rowHeight = await today.evaluate(
      (row) => row.getBoundingClientRect().height,
    );
    await scrollUntilUnmounted(scroller, today);

    // Not in a second tab: this tab takes over what a closed one leaves in the
    // browser, and would show it without a read.
    await saveBlocks(page, documentId, [block("paragraph", remote)]);

    let resume!: () => void;
    const waiting = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await page.route(requests.reads, async (route) => {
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
      pendingOffset = await headingOffset();
    } finally {
      resume();
    }
    await expect(editor).toHaveText(remote);
    await expect(editor).toHaveAttribute("contenteditable", "true");
    expect(await headingOffset()).toBeCloseTo(pendingOffset, 0);
  });
});
