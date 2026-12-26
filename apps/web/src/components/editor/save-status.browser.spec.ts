import type { Page } from "@playwright/test";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import {
  expect,
  refuseSaves,
  requests,
  test,
} from "~/testing/browser/fixtures";
import { pageText, saveStatus } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const COMMITS = requests.saves;
const TITLES = "**/api/trpc/*pages.updateTitle**";
const PAGE = `${home}/pages/${fixtureId(24)}`;
const LINES = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} of a page`);

// Not by role: the editor is only a textbox while it can be edited.
const body = (page: Page) => pageText(page);
const icon = (page: Page, name: string) =>
  page.locator("header").getByRole("button", { exact: true, name });

async function openLongPage(page: Page) {
  await page.goto(PAGE);
  await expect(body(page)).toHaveAttribute("contenteditable", "true");
  await body(page).fill(LINES.join("\n"));
  await expect(saveStatus(page)).toContainText("Saved");
}

test("a lost connection shows in the header and never moves the text", async ({
  page,
  context,
}) => {
  await openLongPage(page);
  const scroller = page.locator("[data-app-container]");
  const top = async (line: string) => {
    const box = await body(page).getByText(line, { exact: true }).boundingBox();
    if (!box) throw new Error(`${line} is not visible`);
    return box.y;
  };

  for (const { scrollTop, line } of [
    { line: "Line 2 of a page", scrollTop: 0 },
    { line: "Line 35 of a page", scrollTop: 900 },
  ]) {
    await scroller.evaluate((element, value) => {
      element.scrollTop = value;
    }, scrollTop);
    await expect(body(page).getByText(line, { exact: true })).toBeInViewport();
    const before = await top(line);

    await context.setOffline(true);
    // On a phone, the header was hidden by scrolling down.
    await expect(icon(page, "Offline")).toBeInViewport({ ratio: 0.99 });
    expect(await top(line)).toBeCloseTo(before, 0);

    await context.setOffline(false);
    await expect(icon(page, "Offline")).toBeHidden();
    await expect(body(page)).toHaveAttribute("contenteditable", "true");
    expect(await top(line)).toBeCloseTo(before, 0);
  }
});

test("without storage on the device, writing goes on offline, and leaving asks first", async ({
  page,
  context,
}) => {
  // Some private modes refuse IndexedDB. Edits cannot outlast a reload there.
  await page.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", { value: undefined }),
  );
  await openLongPage(page);
  await context.setOffline(true);
  await expect(icon(page, "Offline")).toBeVisible();
  await expect(body(page)).toHaveAttribute("contenteditable", "true");
  await body(page).locator("p").last().click();
  await page.keyboard.insertText(" Written offline.");
  const leavingAsks = () =>
    page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
  await expect.poll(leavingAsks).toBe(true);

  await icon(page, "Offline").click();
  await expect(page.getByRole("dialog")).toContainText(
    "Your edits will be saved once the connection is back.",
  );
  await page.keyboard.press("Escape");
  await context.setOffline(false);
  await expect(saveStatus(page)).toContainText("Saved");
  expect(await leavingAsks()).toBe(false);
  await page.reload();
  await expect(body(page)).toContainText("Written offline.");
});

test("the journal shows a lost connection once, not for every entry", async ({
  page,
  context,
}) => {
  await page.goto(`${home}/journal`);
  await expect(body(page)).toHaveAttribute("contenteditable", "true");
  await context.setOffline(true);
  await expect(icon(page, "Offline")).toBeVisible();
  await expect(page.getByText(/^Offline/)).toHaveCount(1); // For screen readers.
});

test("a title that was not saved can be tried again from the header", async ({
  page,
}) => {
  await page.goto(PAGE);
  await expect(body(page)).toHaveAttribute("contenteditable", "true");
  await page.route(TITLES, (route) => route.abort());
  await page.getByPlaceholder("New page").fill(`Retried ${Date.now()}`);
  await icon(page, "Title not saved").click();
  await page.unroute(TITLES);
  await page.getByRole("button", { exact: true, name: "Try again" }).click();
  await expect(saveStatus(page)).toContainText("Saved");
  await expect(page.getByRole("button", { name: "Try again" })).toBeHidden();
});

test("typing through an editing pause leaves its dialog open, and the header opens it again", async ({
  page,
}) => {
  await openLongPage(page);
  await refuseSaves(page);

  const dialog = page.getByRole("alertdialog");
  await body(page).locator("p").last().click();
  await page.keyboard.insertText(" and");
  await page.keyboard.type(" words that keep coming after the pause", {
    delay: 60,
  });
  await expect(dialog).toBeVisible();
  // A space or Enter must not press a button that the writer has not seen.
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  expect(
    await dialog.evaluate((element) => [
      element.scrollWidth - element.clientWidth,
      element.scrollHeight - element.clientHeight,
    ]),
  ).toEqual([0, 0]);

  await dialog.getByRole("button", { name: "Review my edits first" }).click();
  await expect(dialog).toBeHidden();
  // The pause stopped the typing at some point.
  await expect(body(page)).toContainText("Line 60 of a page and");
  // Typing does nothing now, so the icon answers.
  await page.keyboard.press("a");
  await expect
    .poll(() =>
      icon(page, "Editing paused").evaluate(
        ({ parentElement }) =>
          parentElement && getComputedStyle(parentElement).outlineStyle,
      ),
    )
    .toBe("solid");
  await icon(page, "Editing paused").click();
  await page.unroute(COMMITS);
  await dialog
    .getByRole("button", { name: "Discard unsaved edits and reopen" })
    .click();
  await expect(dialog).toBeHidden();
  await expect(body(page)).toHaveAttribute("contenteditable", "true");
  await expect(body(page)).not.toContainText("Line 60 of a page and");
});
