import type { Page } from "@playwright/test";
import { expect, selectJournalView, test } from "~/testing/browser/fixtures";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The dates at the top of the journal feed. */
const headings = (page: Page) => page.locator("[data-journal-entry] h2");

const longDate = (date: Date) =>
  date.toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    weekday: "long",
    year: "numeric",
  });

// The server runs in UTC, so in the evening in America its date is tomorrow,
// and in the morning in Asia its date is still yesterday.
for (const [name, days] of [
  ["behind", -1],
  ["ahead of", 1],
] as const)
  test(`the journal starts with today for a reader ${name} the server's date`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(Date.now() + days * DAY_MS);
    for (const view of ["Entries", "Timeline"] as const) {
      await page.goto("/journal");
      await selectJournalView(page, view);
      await expect(headings(page).first()).toHaveText("Today");
      await expect(headings(page).filter({ hasText: "Today" })).toHaveCount(1);
    }
  });

test("a journal left open overnight starts with the new day", async ({
  page,
}) => {
  const now = new Date();
  await page.goto("/journal");
  await selectJournalView(page, "Timeline");
  await expect(headings(page).first()).toHaveText("Today");

  await page.clock.setFixedTime(now.getTime() + DAY_MS);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(headings(page).nth(1)).toHaveText(longDate(now));
  await expect(headings(page).first()).toHaveText("Today");
});
