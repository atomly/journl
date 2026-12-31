import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

test("a day that can't be read leaves the days around it alone", async ({
  page,
}) => {
  await page.goto(`${home}/journal/2020-01-21`);
  await expect(page.locator('[data-journal-day="2020-01-21"]')).toContainText(
    "This entry can’t be shown.",
  );
  await expect(
    page.getByText("Pagination entry 12", { exact: true }),
  ).toBeVisible();
  // The header explains it when asked.
  await page.getByRole("button", { name: "Entry not opened" }).click();
  const details = page.getByRole("dialog");
  await expect(details).toContainText("It has not been changed");
  await page.keyboard.press("Escape");
  await expect(details).toHaveCount(0);
});

test("older entries that did not load come after Try again, and the others stay", {
  tag: "@computer",
}, async ({ page }) => {
  const olderEntries = /journal\.getFeed.*before/;
  await page.route(olderEntries, (route) => route.abort());
  await page.goto(`${home}/journal`);
  const entry = (number: number) =>
    page.getByText(`Pagination entry ${number}`, { exact: true });
  await entry(1).hover();
  await page.mouse.wheel(0, 10_000);
  await expect(
    page.getByText("Older entries couldn’t be loaded."),
  ).toBeVisible();
  await expect(entry(10)).toBeVisible();

  await page.unroute(olderEntries);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(entry(12)).toBeVisible();
});
