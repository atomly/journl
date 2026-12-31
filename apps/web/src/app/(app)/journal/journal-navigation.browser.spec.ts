import type { Page, TestInfo } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  expectSaved,
  journalEditor,
  observePageErrors,
  test,
} from "~/testing/browser/fixtures";
import { saveStatus, settle } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const day = (page: Page, date: string) =>
  page.locator(`[data-journal-day="${date}"]`);
const header = (page: Page) => page.locator("header[data-hidden]");

/** How far below the top of the page a day starts. */
async function top(page: Page, date: string) {
  const scroller = await page.locator("[data-app-container]").boundingBox();
  const box = await day(page, date).boundingBox();
  return box && scroller ? box.y - scroller.y : Number.NaN;
}

/** Scrolling can round a position to a whole pixel. */
const expectTop = (page: Page, date: string, expected: number) =>
  expect
    .poll(async () => Math.abs((await top(page, date)) - expected))
    .toBeLessThanOrEqual(1.5);

/**
 * Read on, until the page remembers the place. On a phone that hides the header,
 * which gives its space back: a place saved before that is off by its height.
 */
async function readOn(page: Page, isMobile: boolean, distance: number) {
  const scroll = (by: number) =>
    page.locator("[data-app-container]").evaluate((element, by) => {
      element.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
      element.scrollTop += by;
    }, by);
  await scroll(distance - 20);
  if (isMobile)
    await expect(header(page)).toHaveAttribute("data-hidden", "true");
  await scroll(20);
  await expect
    .poll(async () => {
      const saved = await page.evaluate(
        () => window.history.state.journalPosition,
      );
      if (!saved) return Number.NaN;
      return Math.abs((await top(page, saved.date)) + saved.offset);
    })
    .toBeLessThanOrEqual(1.5);
}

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

  test("a picked day opens in place, and Back, Forward and reload return to it", async ({
    page,
    isMobile,
  }) => {
    const errors = await observePageErrors(page);
    await page.goto(`${pagination}/journal/2020-01-31`);
    await expect(journalEditor(page, "2020-01-31")).toBeEditable();
    const start = isMobile ? 54 : 14;
    await expectTop(page, "2020-01-31", start);

    await pick(page, isMobile, /January 26, 2020, has writing/);
    await expect(page).toHaveURL(/\/journal\/2020-01-26$/);
    await expectTop(page, "2020-01-26", start);
    await expect(header(page)).toContainText(
      isMobile ? "Jan 26, 2020" : "January 26, 2020",
    );
    // Picking a written day is for reading. It must not open a keyboard.
    await expect(journalEditor(page, "2020-01-26")).toBeEditable();
    if (isMobile)
      await expect(journalEditor(page, "2020-01-26")).not.toBeFocused();

    await page.goBack();
    await expect(page).toHaveURL(/\/journal\/2020-01-31$/);
    await expectTop(page, "2020-01-31", start);
    await page.goForward();
    await expect(page).toHaveURL(/\/journal\/2020-01-26$/);
    await expectTop(page, "2020-01-26", start);

    // A reload returns to the line being read, not only to the day.
    await readOn(page, isMobile, 160);
    const place = await top(page, "2020-01-26");
    expect(place).toBeLessThan(start - 50);
    await page.reload();
    await expect(journalEditor(page, "2020-01-26")).toBeEditable();
    await expectTop(page, "2020-01-26", place);
    expect(errors).toEqual([]);
  });

  test("the header stays on a phone when a finger goes down as a day opens", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Only a phone hides the header");
    // The list has just moved the page to the day, and the header hasn't
    // counted that yet.
    await page.addInitScript(() => {
      const touch = (event: Event) => {
        const { target } = event;
        if (!(target instanceof Element)) return;
        if (!target.matches("[data-app-container]") || !target.scrollTop)
          return;
        window.removeEventListener("scroll", touch, true);
        window.dispatchEvent(new Event("pointerdown"));
        document.documentElement.dataset.touched = "true";
      };
      window.addEventListener("scroll", touch, true);
    });
    await page.goto(`${pagination}/journal/2020-01-31`);
    await expect(page.locator("html[data-touched]")).toBeAttached();
    await expect(journalEditor(page, "2020-01-31")).toBeEditable();
    await settle(page);
    await expect(header(page)).toHaveAttribute("data-hidden", "false");
  });

  test("days on both sides of an opened date load while scrolling", async ({
    page,
  }) => {
    await page.goto(`${pagination}/journal/2020-01-24`);
    await expect(journalEditor(page, "2020-01-24")).toBeEditable();
    await expect.poll(() => top(page, "2020-01-24")).toBeGreaterThan(0);
    for (const [step, text] of [
      [-300, "Pagination entry 1"],
      [300, "Pagination entry 12"],
    ] as const)
      await expect(async () => {
        await page
          .locator("[data-app-container]")
          .evaluate((element, distance) => {
            element.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
            element.scrollTop += distance;
          }, step);
        await expect(page.getByText(text, { exact: true })).toBeInViewport({
          timeout: 300,
        });
      }).toPass({ intervals: [50], timeout: 30_000 });
  });

  test("an opened day stays on the page while days load above it", async ({
    page,
  }) => {
    // A busy browser reports late that the page has scrolled. Here it never
    // does, so the list has to know its own position.
    await page.addInitScript(() => {
      for (const type of ["scroll", "scrollend"])
        window.addEventListener(
          type,
          (event) => event.stopImmediatePropagation(),
          true,
        );
    });
    let loadNewer = () => {};
    const newer = new Promise<void>((resolve) => {
      loadNewer = resolve;
    });
    await page.route("**/api/trpc/*journal.getFeed*", async (route) => {
      if (decodeURIComponent(route.request().url()).includes('"after"'))
        await newer;
      await route.continue();
    });
    await page.goto(`${pagination}/journal/2019-06-15`);
    await expect(journalEditor(page, "2019-06-15")).toBeEditable();
    const opened = await day(page, "2019-06-15").elementHandle();
    const scrolled = () =>
      page
        .locator("[data-app-container]")
        .evaluate(({ scrollTop }) => scrollTop);
    const before = await scrolled();
    loadNewer();
    await expect.poll(scrolled).toBeGreaterThan(before + 500);
    // The same element. A new one would have a new editor, without the caret.
    expect(await opened?.evaluate((element) => element.isConnected)).toBe(true);
    await expect(day(page, "2019-06-15")).toBeInViewport();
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

  test("a long entry above many short ones keeps the place of a day and of a line in it", async ({
    page,
    isMobile,
  }, info) => {
    // The list guesses the height of a row until it has measured it, and then
    // moves the page itself.
    const year = ownYear(info) - 10;
    await write(
      page,
      `${year}-06-10`,
      "A long entry above. ".repeat(400),
      pagination,
    );
    const date = `${year}-06-01`;
    await page.goto(`${pagination}/journal/${date}`);
    await expect(journalEditor(page, date)).toBeEditable();
    await expect(day(page, `${year}-06-10`)).toBeAttached();
    await expectTop(page, date, isMobile ? 54 : 14);
    await expect(journalEditor(page, date)).toBeInViewport();

    // A reload far down the long entry must not end up past it.
    const long = `${year}-06-10`;
    await page.goto(`${pagination}/journal/${long}`);
    await expect(journalEditor(page, long)).toBeEditable();
    await readOn(page, isMobile, 900);
    const place = await top(page, long);
    expect(place).toBeLessThan(-500);
    await page.reload();
    await expect(journalEditor(page, long)).toBeEditable();
    await expectTop(page, long, place);

    // Other tests expect the seeded writing right below today.
    await journalEditor(page, long).fill("");
    await expectSaved(page);
  });
});

test("an empty day is ready for writing, and is saved only once written on", async ({
  page,
  isMobile,
}, info) => {
  const year = ownYear(info);
  await write(page, `${year}-03-10`, "The first note of spring");
  await pick(page, isMobile, new RegExp(`March 5, ${year}$`));
  const date = `${year}-03-05`;
  await expect(page).toHaveURL(new RegExp(`/journal/${date}$`));
  const editor = journalEditor(page, date);
  await expect(editor).toBeEditable();
  const hint = page.getByText("Nothing is saved until you write.");
  await expect(day(page, date).getByText(/^Nothing is saved/)).toBeVisible();
  // On phones the keyboard waits for a tap.
  if (isMobile) await editor.tap();
  await expect(editor).toBeFocused();
  await page.keyboard.type("Written later");
  await expect(day(page, date).getByText(/^Nothing is saved/)).toHaveCount(0);
  await expect(saveStatus(page)).toContainText("Saved");
  await openCalendar(page, isMobile);
  await expect(
    page.getByRole("grid").getByRole("button", {
      name: new RegExp(`March 5, ${year}, has writing$`),
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("grid")).toBeHidden();

  // Looking at an empty day leaves nothing behind.
  await pick(page, isMobile, new RegExp(`March 20, ${year}$`));
  await expect(journalEditor(page, `${year}-03-20`)).toBeEditable();
  await expect(hint).toBeVisible();
  await page.goto(`${home}/journal/${date}`);
  await expect(editor).toHaveText("Written later");
  await expect(day(page, `${year}-03-20`)).toHaveCount(0);
});

test("days without writing fold into one line, which offers each of them", async ({
  page,
}, info) => {
  const year = ownYear(info);
  await write(page, `${year}-06-10`, "After the break");
  await write(page, `${year}-06-05`, "Before the break");
  const gap = page.getByRole("button", {
    name: `Jun 6 – 9, ${year} 4 days without writing`,
  });
  // While writing on a phone, the toolbar floats over this line.
  await journalEditor(page, `${year}-06-05`).blur();
  await expect(gap).toHaveAttribute("aria-expanded", "false");
  await gap.click();
  await expect(gap).toHaveAttribute("aria-expanded", "true");
  const days = page.locator(".journal-gap li button");
  await expect(days).toHaveCount(4);
  await page
    .getByRole("button", { name: new RegExp(`^8 .*, June ${year}$`) })
    .click();
  await expect(page).toHaveURL(new RegExp(`/journal/${year}-06-08$`));
  await expect(journalEditor(page, `${year}-06-08`)).toBeEditable();
  // The day it opened splits the line in two.
  await expect(
    page.getByRole("button", { name: `Jun 9, ${year} nothing written` }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: `Jun 6 – 7, ${year} 2 days without writing`,
    }),
  ).toBeVisible();
  await page.goBack();
  await expect(gap).toBeVisible();
});

test("later days stay folded above today until asked for", async ({
  page,
}, info) => {
  const year = ownYear(info);
  await write(page, `${year}-09-01`, "Something to look forward to");
  await page.goto(`${home}/journal`);
  const days = page.locator("[data-journal-day]");
  await expect(days.first()).toContainText("· Today");
  await page.getByRole("button", { name: /^Upcoming/ }).click();
  await expect(days.filter({ hasText: "· Upcoming" }).last()).toBeInViewport();
  await expect(page).toHaveURL(/\/journal$/);
  await header(page)
    .getByRole("button", { exact: true, name: "Today" })
    .click();
  await expect(days.first()).toContainText("· Today");
  await expect(days.first()).toBeInViewport();
});

test("a day below a long entry keeps its place, also while the page reloads", async ({
  page,
}, info) => {
  // Older than the long entry, so that one loads above it.
  const date = `${1960 + (ownYear(info) - 2031)}-04-01`;
  await page.addInitScript(() => {
    const places: unknown[] = [];
    const replace = window.history.replaceState.bind(window.history);
    window.history.replaceState = (state, ...rest) => {
      if (state?.journalPosition) places.push(state.journalPosition.date);
      replace(state, ...rest);
    };
    Object.assign(window, { savedPlaces: places });
  });
  await write(page, date, "Below a long entry");
  await expect(day(page, browserFixture.longJournalDate)).toBeAttached();
  const place = await top(page, date);
  await page.reload();
  await expect(journalEditor(page, date)).toBeEditable();
  await expectTop(page, date, place);
  await expect(header(page)).toContainText(`${date.slice(0, 4)}`);
  // An in-between place would open the wrong day if the page reloaded again.
  await page.waitForTimeout(1000);
  const places = await page.evaluate(
    () => (window as typeof window & { savedPlaces: string[] }).savedPlaces,
  );
  expect(places.filter((other) => other !== date)).toEqual([]);
  await expectTop(page, date, place);
});

test("an address that is not a date has no journal", async ({ page }) => {
  await page.goto(`${home}/journal/2020-02-31`);
  await expect(page.locator("[data-journal-day]")).toHaveCount(0);
  await expect(page.locator(".journal-layout")).toHaveCount(0);
});
