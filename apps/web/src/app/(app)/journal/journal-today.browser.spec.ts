import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The days in the journal, newest first. */
const days = (page: Page) => page.locator("[data-journal-day]");

const localDate = (time: number) => new Date(time).toLocaleDateString("sv-SE");

// The server runs in UTC, so in the evening in America its date is tomorrow.
test("the journal starts with today for a reader behind the server's date", {
  tag: "@computer",
}, async ({ page }) => {
  const now = Date.now() - DAY_MS;
  await page.clock.setFixedTime(now);
  await page.goto(`${home}/journal`);
  await expect(days(page).first()).toHaveAttribute(
    "data-journal-day",
    localDate(now),
  );
  await expect(days(page).first()).toContainText("· Today");
  await expect(days(page).filter({ hasText: "· Today" })).toHaveCount(1);
});
