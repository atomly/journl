import type { Page, TestInfo } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  expectSaved,
  journalEditor,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const day = (page: Page, date: string) =>
  page.locator(`[data-journal-day="${date}"]`);
const header = (page: Page) => page.locator("header[data-hidden]");

/** The calendar opens from the date on phones, and beside Ask Journl. */
async function openCalendar(page: Page, isMobile: boolean) {
  await header(page)
    .getByRole(
      "button",
      isMobile
        ? { name: /, open calendar$/ }
        : { exact: true, name: "Calendar" },
    )
    .click();
  await expect(page.getByRole("grid")).toBeVisible();
}

async function pick(page: Page, isMobile: boolean, name: RegExp) {
  await openCalendar(page, isMobile);
  await page.getByRole("grid").getByRole("button", { name }).click();
  await expect(page.getByRole("grid")).toBeHidden();
}

/** A year that no other test, browser or repeat writes in. */
const ownYear = (info: TestInfo) =>
  2031 +
  info.repeatEachIndex * 2 +
  (info.project.name === "desktop-chromium" ? 0 : 1);

async function write(page: Page, date: string, text: string, workspace = home) {
  await page.goto(`${workspace}/journal/${date}`);
  await expect(journalEditor(page, date)).toBeEditable();
  await journalEditor(page, date).fill(text);
  await expectSaved(page);
}

test.describe("with saved writing", () => {
  test.use({ journalPagination: true });
  const pagination = `/w/${browserFixture.workspaces.paginationOwner}`;

  test("a picked day opens, and Back, Forward and Today lead on from it", async ({
    page,
    isMobile,
  }) => {
    const heading = (date: string) =>
      day(page, date).getByRole("heading", { level: 2 });
    await page.goto(`${pagination}/journal/2020-01-31`);
    await expect(journalEditor(page, "2020-01-31")).toBeEditable();

    await pick(page, isMobile, /January 26, 2020, has writing/);
    await expect(page).toHaveURL(/\/journal\/2020-01-26$/);
    await expect(header(page)).toContainText(/Jan(uary)? 26, 2020/);
    await expect(heading("2020-01-26")).toBeInViewport();
    // Picking a written day is for reading. It must not open a keyboard.
    await expect(journalEditor(page, "2020-01-26")).toBeEditable();
    if (isMobile)
      await expect(journalEditor(page, "2020-01-26")).not.toBeFocused();

    await page.goBack();
    await expect(page).toHaveURL(/\/journal\/2020-01-31$/);
    await expect(header(page)).toContainText(/Jan(uary)? 31, 2020/);
    await page.goForward();
    await expect(page).toHaveURL(/\/journal\/2020-01-26$/);
    await expect(header(page)).toContainText(/Jan(uary)? 26, 2020/);

    await header(page).getByRole("button", { name: "Today" }).click();
    await expect(page).toHaveURL(/\/journal$/);
    await expect(page.getByText("· Today")).toBeInViewport();
  });

  test("a reload returns to the day being read", { tag: "@computer" }, async ({
    page,
  }) => {
    await page.goto(`${pagination}/journal/2020-01-31`);
    await expect(journalEditor(page, "2020-01-31")).toBeEditable();
    await day(page, "2020-01-31").hover();
    await page.mouse.wheel(0, 700);
    await expect(header(page)).toContainText("January 26, 2020");
    // The place is remembered a moment after the scrolling stops.
    await expect
      .poll(() => page.evaluate(() => history.state.journalPosition?.date))
      .toBe("2020-01-26");
    await page.reload();
    await expect(header(page)).toContainText("January 26, 2020");
  });

  test("a long time without writing opens in the calendar", async ({
    page,
  }) => {
    await page.goto(`${pagination}/journal/2020-01-31`);
    await expect(journalEditor(page, "2020-01-31")).toBeEditable();
    await expect(page.getByRole("grid")).toHaveCount(0);
    await page
      .getByRole("button", { name: /^Feb 1, 2020 – .* days without writing$/ })
      .click();
    const grid = page.getByRole("grid");
    await expect(grid).toBeVisible();
    // It opens where the gap ends, to look back from there.
    await expect(grid).not.toHaveAccessibleName(/January 2020/);
    await expect(page).toHaveURL(/\/journal\/2020-01-31$/);
  });
});

test("an empty day is saved only once someone writes on it", async ({
  page,
  isMobile,
}, info) => {
  const year = ownYear(info);
  await write(page, `${year}-03-10`, "The first note of spring");

  await pick(page, isMobile, new RegExp(`March 5, ${year}$`));
  await expect(page).toHaveURL(new RegExp(`/journal/${year}-03-05$`));
  await expect(journalEditor(page, `${year}-03-05`)).toBeEditable();
  await expect(
    page.getByText("Nothing is saved until you write."),
  ).toBeVisible();

  // Only looking at a day leaves nothing behind.
  await write(page, `${year}-03-20`, "Written later");
  await page.reload();
  await expect(journalEditor(page, `${year}-03-20`)).toHaveText(
    "Written later",
  );
  await expect(day(page, `${year}-03-10`)).toBeVisible();
  await expect(day(page, `${year}-03-05`)).toHaveCount(0);
});

test("an address that is not a date has no journal", async ({ page }) => {
  await page.goto(`${home}/journal/2020-02-31`);
  await expect(page.locator("[data-journal-day]")).toHaveCount(0);
  await expect(page.locator(".journal-layout")).toHaveCount(0);
});
