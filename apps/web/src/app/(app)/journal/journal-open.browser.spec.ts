import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "~/testing/browser/fixtures";

const commitRoute = "**/api/trpc/*document.commit**";

const lookUpRoute = "**/api/trpc/*journal.getByDate*";

/** A date no other test writes on, per project and repeat. */
function dateFor(info: TestInfo, month: string) {
  const day = info.project.name === "desktop-chromium" ? "10" : "20";
  return `${2091 + info.repeatEachIndex}-${month}-${day}`;
}

/** Hold back requests of one tab until `release` is called. */
async function hold(page: Page, pattern: string) {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pattern, async (route) => {
    await waiting;
    await route.continue();
  });
  // Later requests pass straight through once released.
  return { release };
}

const entryEditor = (page: Page) =>
  page.getByRole("textbox", { name: "Document editor" });

/** The date's own writing. A card also shows the start of the page it links to. */
const ownText = (page: Page) =>
  entryEditor(page).evaluate((editor) => {
    const copy = document.createElement("div");
    copy.innerHTML = editor.innerHTML;
    for (const card of copy.querySelectorAll("article")) card.remove();
    return copy.textContent;
  });

/** Type at the end of the last paragraph. WebKit's End key depends on the platform. */
async function typeAtEnd(page: Page, text: string) {
  const editor = entryEditor(page);
  await editor.focus();
  await editor
    .locator("p")
    .last()
    .evaluate((paragraph) => {
      window.getSelection()?.collapse(paragraph, paragraph.childNodes.length);
    });
  await page.keyboard.insertText(text);
}

/**
 * Watch for `text` to show in an editor, and report whether that editor had
 * focus at that moment. A document switch must hand focus over as the new
 * document shows, or keys typed right after it are lost. The check runs right
 * after the change that shows the text, before any later task can add focus.
 *
 * @returns Waits for the text, then whether its editor had focus.
 */
async function watchFocusWhenShown(page: Page, text: string) {
  const watch = await page.evaluateHandle(
    (text) => ({
      focused: new Promise<boolean>((resolve) => {
        const observer = new MutationObserver(() => {
          const editor = [
            ...document.querySelectorAll<HTMLElement>(".ProseMirror"),
          ].find(
            (each) =>
              !each.parentElement?.closest(".ProseMirror") &&
              each.textContent?.includes(text),
          );
          if (!editor) return;
          observer.disconnect();
          resolve(document.activeElement === editor);
        });
        observer.observe(document.body, {
          characterData: true,
          childList: true,
          subtree: true,
        });
      }),
    }),
    text,
  );
  return () => watch.evaluate(({ focused }) => focused);
}

async function expectSaved(page: Page) {
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
}

/** Leave the date with a soft navigation, so its saved copy stays in memory. */
async function leaveForJournal(page: Page, isMobile: boolean) {
  // Phones have no back arrow in the header. The sidebar opens over the page.
  if (isMobile)
    await page
      .locator("header")
      .getByRole("button", { exact: true, name: "Toggle Sidebar" })
      .click();
  await (isMobile
    ? page
        .getByRole("dialog", { name: "Notebook navigation" })
        .getByRole("link", { exact: true, name: "Journal" })
    : page.getByRole("link", { exact: true, name: "Back to Journal" })
  ).click();
  await expect(page).toHaveURL(/\/journal$/);
}

test("an empty date takes typing at once and becomes an entry", async ({
  page,
}, info) => {
  const date = dateFor(info, "01");
  const text = `Typed on an empty date ${info.project.name}`;
  const actions = page.getByRole("button", { name: "Convert entry to page" });
  const saves = await hold(page, commitRoute);
  await page.goto(`/journal/${date}`);
  const editor = entryEditor(page);
  try {
    await expect(editor).toBeEditable();
    await editor.focus();
    await page.keyboard.insertText(text);
    await expect(editor).toHaveText(text);
    // It is not an entry before something is saved.
    await expect(actions).toHaveCount(0);
  } finally {
    saves.release();
  }
  await expectSaved(page);
  await expect(actions).toBeVisible();

  await page.reload();
  await expect(editor).toHaveText(text);
  await expect(editor.locator("p")).toHaveCount(1);
});

test("going back to an entry shows its latest text and takes typing", async ({
  isMobile,
  page,
}, info) => {
  const date = dateFor(info, "02");
  await page.goto(`/journal/${date}`);
  await entryEditor(page).fill("Saved entry");
  await expectSaved(page);
  await leaveForJournal(page, isMobile);

  const reads = await hold(page, "**/api/trpc/*document.read*");
  try {
    await page.goBack();
    const editor = entryEditor(page);
    await expect(editor).toHaveText("Saved entry");
    await expect(editor).toBeEditable();
    await typeAtEnd(page, " and more");
    await expect(editor).toHaveText("Saved entry and more");
  } finally {
    reads.release();
  }
  await expectSaved(page);

  await page.reload();
  await expect(entryEditor(page)).toHaveText("Saved entry and more");
});

test("typing in an entry that became a page stays with the page", async ({
  isMobile,
  page,
  context,
}, info) => {
  const date = dateFor(info, "04");
  await page.goto(`/journal/${date}`);
  await entryEditor(page).fill("Kept with the entry");
  await expectSaved(page);
  await leaveForJournal(page, isMobile);

  // Another tab moves the entry to a page while this one is away.
  const peer = await context.newPage();
  try {
    await peer.goto(`/journal/${date}`);
    await expect(entryEditor(peer)).toHaveText("Kept with the entry");
    await peer
      .getByRole("button", { exact: true, name: "Convert entry to page" })
      .click();
    await peer
      .getByRole("textbox", { exact: true, name: "Page title" })
      .fill(`Moved ${date}`);
    await peer
      .getByRole("button", { exact: true, name: "Convert to page" })
      .click();
    await expect(peer).toHaveURL(/\/pages\//);
    await expect(entryEditor(peer)).toHaveText("Kept with the entry");

    // This tab still shows the entry it remembers, and takes typing on it.
    // Asking for the date again fails at first.
    const lookUp = await hold(page, lookUpRoute);
    await page.route(lookUpRoute, (route) => route.abort(), { times: 1 });
    const failed = page.waitForEvent("requestfailed", (request) =>
      request.url().includes("journal.getByDate"),
    );
    let focusedWhenMoved: () => Promise<boolean>;
    try {
      await page.goBack();
      await expect(entryEditor(page)).toHaveText("Kept with the entry");
      await expect(entryEditor(page)).toBeEditable();
      await typeAtEnd(page, " and typed after the move");
      await failed;
      await expectSaved(page);
      focusedWhenMoved = await watchFocusWhenShown(page, `Moved ${date}`);
    } finally {
      lookUp.release();
    }
    // The date shows its new entry, a reference to the page. Typing can go on
    // there without a click.
    expect(await focusedWhenMoved()).toBe(true);
    const text = "Kept with the entry and typed after the move";
    await expect(entryEditor(peer)).toHaveText(text);
    expect(await ownText(page)).toBe("");

    await page.reload();
    await expect(
      entryEditor(page).getByRole("article", { name: `Moved ${date}` }),
    ).toContainText(text);
    expect(await ownText(page)).toBe("");
    await peer.reload();
    await expect(entryEditor(peer)).toHaveText(text);
  } finally {
    await peer.close();
  }
});

test("edits kept for an entry that another device moves to a page come back on the page", async ({
  browser,
  context,
  page,
}, info) => {
  const date = dateFor(info, "05");
  await page.goto(`/journal/${date}`);
  await entryEditor(page).fill("Written online");
  await expectSaved(page);
  await page.route(commitRoute, (route) => route.abort());
  await typeAtEnd(page, " and offline");
  await expect(page.locator("[data-save-status]")).toContainText("Offline");
  // Closing the tab leaves the kept writes on this device.
  await page.close();

  // Another device, without those writes, moves the entry to a page.
  const other = await browser.newContext({
    storageState: await context.storageState(),
  });
  let pagePath: string;
  try {
    const mover = await other.newPage();
    await mover.goto(`/journal/${date}`);
    await expect(entryEditor(mover)).toHaveText("Written online");
    await mover
      .getByRole("button", { exact: true, name: "Convert entry to page" })
      .click();
    await mover
      .getByRole("textbox", { exact: true, name: "Page title" })
      .fill(`Moved offline ${date}`);
    await mover
      .getByRole("button", { exact: true, name: "Convert to page" })
      .click();
    await expect(mover).toHaveURL(/\/pages\//);
    pagePath = new URL(mover.url()).pathname;
  } finally {
    await other.close();
  }

  // Back on this device, the date's new entry does not take the writes.
  const back = await context.newPage();
  await back.goto(`/journal/${date}`);
  await expect(
    entryEditor(back).getByRole("link", { name: `Moved offline ${date}` }),
  ).toBeVisible();
  expect(await ownText(back)).toBe("");

  // The page has the entry's document, so it restores and saves them.
  await back.goto(pagePath);
  await expect(entryEditor(back)).toHaveText("Written online and offline");
  await expectSaved(back);
  await back.reload();
  await expect(entryEditor(back)).toHaveText("Written online and offline");
});
