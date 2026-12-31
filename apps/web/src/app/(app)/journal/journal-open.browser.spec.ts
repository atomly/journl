import type { Locator, Page, TestInfo } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  block,
  documentOf,
  mention,
  saveBlocks,
  words,
} from "~/testing/browser/document-writer";
import {
  expect,
  journalEditor,
  requests,
  test,
} from "~/testing/browser/fixtures";
import {
  pickEntryAction,
  placeCaretAtEnd,
  saveStatus,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const commitRoute = requests.saves;

const _lookUpRoute = "**/api/trpc/*journal.getByDate*";

/** A date no other test writes on, per project and repeat. */
function dateFor(info: TestInfo, month: string) {
  const day = info.project.name === "desktop-chromium" ? "10" : "20";
  return `${2091 + info.repeatEachIndex}-${month}-${day}`;
}

/** Hold back requests of one tab until `release` is called. */
async function _hold(page: Page, pattern: RegExp | string) {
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

/** The one editor of a page. A journal shows several, see `journalEditor`. */
const pageEditor = (page: Page) =>
  page.getByRole("textbox", { name: "Document editor" });

/** The date's own writing. A card also shows the start of the page it links to. */
const ownText = (entry: Locator) =>
  entry.evaluate((editor) => {
    const copy = document.createElement("div");
    copy.innerHTML = editor.innerHTML;
    for (const card of copy.querySelectorAll("article")) card.remove();
    return copy.textContent;
  });

/** Type at the end of the last paragraph. WebKit's End key depends on the platform. */
async function typeAtEnd(editor: Locator, text: string) {
  await editor.focus();
  await editor
    .locator("p")
    .last()
    .evaluate((paragraph) => {
      window.getSelection()?.collapse(paragraph, paragraph.childNodes.length);
    });
  await editor.page().keyboard.insertText(text);
}

/**
 * Watch for `text` to show in an editor, and report whether that editor had
 * focus at that moment. A document switch must hand focus over as the new
 * document shows, or keys typed right after it are lost. The check runs right
 * after the change that shows the text, before any later task can add focus.
 *
 * @returns Waits for the text, then whether its editor had focus.
 */
async function _watchFocusWhenShown(page: Page, text: string) {
  const watch = await page.evaluateHandle(
    (text) => ({
      focused: new Promise<boolean>((resolve) => {
        const observer = new MutationObserver(() => {
          const editor = [
            ...document.querySelectorAll<HTMLElement>("[role=textbox]"),
          ].find(
            (each) =>
              !each.parentElement?.closest("[role=textbox]") &&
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
  await expect(saveStatus(page)).toContainText("Saved");
}

test(
  "edits kept for an entry that another device moves to a page come back on the page",
  { tag: "@computer" },
  async ({ browser, context, page }, info) => {
    const date = dateFor(info, "05");
    await page.goto(`${home}/journal/${date}`);
    await journalEditor(page, date).fill("Written online");
    await expectSaved(page);
    await page.route(commitRoute, (route) => route.abort());
    await typeAtEnd(journalEditor(page, date), " and offline");
    await expect(saveStatus(page)).toContainText("Offline");
    // Closing the tab leaves the kept writes on this device.
    await page.close();

    // Another device, without those writes, moves the entry to a page.
    const other = await browser.newContext({
      storageState: await context.storageState(),
    });
    let pagePath: string;
    try {
      const mover = await other.newPage();
      await mover.goto(`${home}/journal/${date}`);
      await expect(journalEditor(mover, date)).toHaveText("Written online");
      await convertToPage(mover, date, `Moved offline ${date}`);
      pagePath = new URL(mover.url()).pathname;
    } finally {
      await other.close();
    }

    // Back on this device, the date's new entry does not take the writes.
    const back = await context.newPage();
    await back.goto(`${home}/journal/${date}`);
    const entry = journalEditor(back, date);
    await expect(
      entry.getByRole("link", { name: `Moved offline ${date}` }),
    ).toBeVisible();
    expect(await ownText(entry)).toBe("");

    // The page has the entry's document, so it restores and saves them.
    await back.goto(pagePath);
    await expect(pageEditor(back)).toHaveText("Written online and offline");
    await expectSaved(back);
    await back.reload();
    await expect(pageEditor(back)).toHaveText("Written online and offline");
  },
);

/**
 * Scroll like a reader. Until then, the list keeps the opened day in its place,
 * and undoes the scrolling that Playwright does before a click.
 */
const takeOver = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event("wheel")));

test("a link to a block names its own day, and leads there also when that day is open", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          document.documentElement.dataset.copied = text;
        },
      },
    });
  });
  const open = dateFor(info, "10");
  const other = open.replace(/\d$/, "1");
  await page.goto(`${home}/journal/${open}`);
  await expect(journalEditor(page, open)).toBeEditable();
  const target = block("paragraph", "The linked line");
  const documentId = await documentOf(page, other);
  await saveBlocks(page, await documentOf(page, open), [
    block("paragraph", "The day in the address"),
  ]);
  await saveBlocks(page, documentId, [
    block("paragraph", [
      words("See "),
      mention({ blockId: target.id, documentId }),
    ]),
    ...Array.from({ length: 50 }, (_, index) =>
      block("paragraph", `Line ${index + 1}`),
    ),
    target,
    ...Array.from({ length: 50 }, (_, index) =>
      block("paragraph", `Line ${index + 52}`),
    ),
  ]);
  await page.reload();
  const line = journalEditor(page, other).getByText("The linked line", {
    exact: true,
  });
  await expect(line).toBeAttached();
  await takeOver(page);
  await placeCaretAtEnd(line);
  await expect(page).toHaveURL(new RegExp(`/journal/${open}$`));
  await page.keyboard.press("Alt+F10");
  await page.getByRole("button", { exact: true, name: "More actions" }).click();
  await page
    .getByRole("menuitem", { exact: true, name: "Copy block link" })
    .click();
  const copied = page.locator("html");
  await expect(copied).toHaveAttribute(
    "data-copied",
    new RegExp(`/journal/${other}#block=${target.id}$`),
  );
  const link = await copied.getAttribute("data-copied");

  await page.goto(`${home}/pages`);
  await page.goto(link ?? "");
  await expect(line).toBeInViewport({ ratio: 1 });
  // The list settles after it opened, and must not go back to the first line.
  await page.waitForTimeout(1000);
  await expect(line).toBeInViewport({ ratio: 1 });

  await takeOver(page);
  await journalEditor(page, other).locator("a").click();
  await page
    .getByRole("dialog")
    .getByRole("link", { exact: true, name: "Open source" })
    .click();
  await expect(line).toBeInViewport({ ratio: 1 });
});

/** Move the entry of a date to a page, and wait for that page. */
async function convertToPage(page: Page, date: string, title: string) {
  // The controls of a day show once someone turns to it.
  await journalEditor(page, date).focus();
  await pickEntryAction(page, date, "Convert to page…");
  await page
    .getByRole("textbox", { exact: true, name: "Page title" })
    .fill(title);
  await page
    .getByRole("button", { exact: true, name: "Convert to page" })
    .click();
  await expect(page).toHaveURL(/\/pages\//);
}
