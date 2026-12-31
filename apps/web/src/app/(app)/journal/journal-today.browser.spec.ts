import type { Page } from "@playwright/test";
import { journalTitle } from "~/lib/journal-date";
import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  expectSaved,
  journalEditor,
  test,
} from "~/testing/browser/fixtures";
import { settle } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The days in the journal, newest first. */
const days = (page: Page) => page.locator("[data-journal-day]");

const localDate = (time: number) => new Date(time).toLocaleDateString("sv-SE");

// The server runs in UTC, so in the evening in America its date is tomorrow,
// and in the morning in Asia its date is still yesterday.
for (const [name, offset] of [
  ["behind", -1],
  ["ahead of", 1],
] as const)
  test(`the journal starts with today for a reader ${name} the server's date`, async ({
    page,
  }) => {
    const now = Date.now() + offset * DAY_MS;
    await page.clock.setFixedTime(now);
    await page.goto(`${home}/journal`);
    await expect(days(page).first()).toHaveAttribute(
      "data-journal-day",
      localDate(now),
    );
    await expect(days(page).first()).toContainText("· Today");
    await expect(days(page).filter({ hasText: "· Today" })).toHaveCount(1);
  });

test("a journal left open overnight starts with the new day", async ({
  page,
}) => {
  const now = Date.now();
  await page.goto(`${home}/journal`);
  await expect(days(page).first()).toContainText("· Today");

  await page.clock.setFixedTime(now + DAY_MS);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(days(page).first()).toHaveAttribute(
    "data-journal-day",
    localDate(now + DAY_MS),
  );
  await expect(days(page).first()).toContainText("· Today");
  // The day that ended stays, so writing on it is never interrupted.
  await expect(days(page).nth(1)).toContainText(journalTitle(localDate(now)));
  await expect(days(page).nth(1)).not.toContainText("· Today");
});

test("the header stays on a phone when a new day starts above the one on screen", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Only a phone hides the header");
  const now = Date.now();
  // The line of upcoming days, above the list, has to stay too.
  const later = localDate(now + 400 * DAY_MS);
  await page.goto(`${home}/journal/${later}`);
  await expect(journalEditor(page, later)).toBeEditable();
  await journalEditor(page, later).fill("Planned");
  await expectSaved(page);
  await page.goto(`${home}/journal`);
  await expect(days(page).first()).toContainText("· Today");
  await expect(page.getByRole("button", { name: /^Upcoming/ })).toBeVisible();
  const opened = page.locator(`[data-journal-day="${localDate(now)}"]`);
  const top = async () => (await opened.boundingBox())?.y;
  // The day moves a little while the journal opens.
  await expect(opened.getByRole("textbox")).toBeEditable();
  await settle(page);
  const before = await top();

  await page.clock.setFixedTime(now + DAY_MS);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(days(page).first()).toHaveAttribute(
    "data-journal-day",
    localDate(now + DAY_MS),
  );
  // Nobody scrolled. The day being read stays, and so does the header.
  await settle(page);
  expect(await top()).toBe(before);
  await expect(page.locator("header[data-hidden]")).toHaveAttribute(
    "data-hidden",
    "false",
  );
  await page.getByRole("button", { exact: true, name: "Search notes" }).tap();
  await expect(page.getByRole("dialog")).toBeVisible();
});
