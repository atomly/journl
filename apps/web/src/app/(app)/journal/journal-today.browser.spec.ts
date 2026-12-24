import type { Page } from "@playwright/test";
import { journalTitle } from "~/lib/journal-date";
import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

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
