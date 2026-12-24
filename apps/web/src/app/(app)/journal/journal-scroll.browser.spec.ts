import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.scrollOwner}`;

test.use({ journalScroll: true });

const DAY = "2018-10-14";

/** Slow enough that entries arrive while the page is being read. */
async function openSlowly(page: Page, delay = 800) {
  let newer = 0;
  await page.route("**/api/trpc/*journal.getFeed*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    await route.continue();
    if (decodeURIComponent(route.request().url()).includes('"after"')) newer++;
  });
  await page.goto(`${home}/journal/${DAY}`);
  await page.locator(`[data-journal-day="${DAY}"]`).waitFor();
  // The reader takes over, so the page no longer returns to the opened day.
  await page.evaluate(() => window.dispatchEvent(new Event("wheel")));
  return { newer: () => newer };
}

/**
 * Scroll by `step` in every frame, and report each time the text moved by
 * anything else.
 *
 * @param options.fling - Scroll like the momentum of a finger on iOS 27. It
 *   keeps its own position, so it drops any position that the page sets.
 * @returns The moves, and the height of the page in the last frame of the
 *   scroll. Afterwards the days that loaded meanwhile can take their place at
 *   any moment.
 */
async function jumps(
  page: Page,
  {
    fling = false,
    ms,
    pause = 0,
    step,
  }: { fling?: boolean; ms: number; pause?: number; step: number },
) {
  return page.evaluate(
    async ({ fling, ms, pause, step }) => {
      const scroller = document.querySelector("[data-app-container]");
      if (!scroller) throw new Error("The page does not scroll");
      const places = () => {
        const { bottom, top } = scroller.getBoundingClientRect();
        const found = new Map<string, number>();
        for (const day of scroller.querySelectorAll("[data-journal-day]"))
          for (const line of [day, ...day.querySelectorAll("p, li")]) {
            const box = line.getBoundingClientRect();
            if (box.top >= top && box.top < bottom)
              found.set(
                `${day.getAttribute("data-journal-day")} ${line.tagName} ${line.textContent?.slice(0, 24)}`,
                box.top,
              );
          }
        return found;
      };
      const found: { at: number; moved: number | "lost" }[] = [];
      // Read what a frame shows: after the page has corrected its own layout,
      // which is why this observer comes last.
      const probe = document.createElement("div");
      probe.style.cssText = "position: fixed; height: 1px; width: 1px";
      document.body.append(probe);
      let shown = () => {};
      new ResizeObserver(() => shown()).observe(probe);
      const frame = () =>
        new Promise<Map<string, number>>((resolve) => {
          shown = () => resolve(places());
          requestAnimationFrame(() => {
            probe.style.width = probe.style.width === "1px" ? "2px" : "1px";
          });
        });
      // Scrolling by script ends after each step. Momentum ends once.
      const hideEnd = (event: Event) => event.stopImmediatePropagation();
      if (fling) {
        window.addEventListener("scrollend", hideEnd, true);
        scroller.dispatchEvent(new Event("touchstart"));
        scroller.dispatchEvent(new Event("touchend"));
      }
      let momentum = scroller.scrollTop;
      const start = performance.now();
      let asked = 0;
      let before = await frame();
      while (performance.now() - start < ms) {
        const at = performance.now() - start;
        // Stopping between flings lets the page settle, as a reader would.
        if (fling) {
          const from = momentum;
          momentum = Math.max(0, momentum + step);
          scroller.scrollTop = momentum;
          scroller.dispatchEvent(new Event("scroll"));
          asked = momentum - from;
        } else if (step && at % (500 + pause) < 500) {
          const from = scroller.scrollTop;
          scroller.scrollBy(0, step);
          // A finger or a wheel moves the page and reports it at once. After
          // a script, the browser waits for the next frame.
          scroller.dispatchEvent(new Event("scroll"));
          asked = scroller.scrollTop - from;
        } else asked = 0;
        const now = await frame();
        const moves = [...now].flatMap(([line, top]) => {
          const was = before.get(line);
          return was === undefined ? [] : [top - was + asked];
        });
        const moved = moves.sort((a, b) => a - b)[moves.length >> 1] ?? "lost";
        if (moved === "lost" || Math.abs(moved) > 1.5)
          found.push({ at: Math.round(at), moved });
        before = now;
      }
      const height = scroller.scrollHeight;
      if (fling) {
        window.removeEventListener("scrollend", hideEnd, true);
        scroller.dispatchEvent(new Event("scrollend"));
      }
      return { found, height };
    },
    { fling, ms, pause, step },
  );
}

/**
 * Follow where the day is on the screen, from the first frame that shows it.
 * Call it before the page opens.
 */
async function followDay(page: Page, date: string) {
  await page.addInitScript((date) => {
    const tops: (number | "gone")[] = [];
    Object.assign(window, { dayTops: tops });
    let shown: Element | undefined;
    const frame = () => {
      requestAnimationFrame(frame);
      const day = document.querySelector(`[data-journal-day="${date}"]`);
      // Also when it came back since: its editor started over.
      if (shown && day !== shown) tops.push("gone");
      if (!day) return;
      shown = day;
      // The first report has the place that this frame shows, after the page
      // has corrected its own layout.
      const observer = new IntersectionObserver((entries) => {
        observer.disconnect();
        if (day.checkVisibility({ visibilityProperty: true }))
          for (const entry of entries) tops.push(entry.boundingClientRect.top);
      });
      observer.observe(day);
    };
    requestAnimationFrame(frame);
  }, date);
  const tops = () =>
    page.evaluate(
      () =>
        (window as unknown as { dayTops: (number | "gone")[] }).dayTops ?? [],
    );
  return {
    /**
     * Each place that differs from the first one, by more than a rounding, and
     * `gone` when the day left the page.
     */
    async moves() {
      const seen = (await tops()).length;
      await expect
        .poll(async () => (await tops()).length)
        .toBeGreaterThan(seen + 30);
      const [first, ...rest] = await tops();
      const moved = rest.filter(
        (top) => !(Math.abs(Number(top) - Number(first)) <= 1),
      );
      return [...new Set(moved)].map((top) => `${first} -> ${top}`);
    },
  };
}

test("an opened day is in its place from the first frame", async ({ page }) => {
  const day = await followDay(page, DAY);
  await page.goto(`${home}/journal/${DAY}`);
  await expect(journalEditor(page, DAY)).toBeEditable();
  expect(await day.moves()).toEqual([]);
});

test("a reload shows the line being read from the first frame", async ({
  page,
}) => {
  const saved = () =>
    page.evaluate(() => JSON.stringify(window.history.state.journalPosition));
  await page.goto(`${home}/journal/${DAY}`);
  await expect(journalEditor(page, DAY)).toBeEditable();
  const arrived = await saved();
  await page.locator("[data-app-container]").evaluate((scroller) => {
    scroller.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    scroller.scrollTop += 260;
  });
  await expect.poll(saved).not.toBe(arrived);
  const day = await followDay(page, DAY);
  await page.reload();
  await expect(journalEditor(page, DAY)).toBeEditable();
  expect(await day.moves()).toEqual([]);
});

test("an old day stays in place while the days around it load", async ({
  page,
}) => {
  const feed = await openSlowly(page);
  // Close enough to the first day that more of them load above it.
  await page
    .locator("[data-app-container]")
    .evaluate((scroller) => scroller.scrollBy(0, -700));
  expect((await jumps(page, { ms: 3000, step: 0 })).found).toEqual([]);
  expect(feed.newer()).toBeGreaterThan(0);
});

test("the text follows the scroll while newer days load above", async ({
  page,
}) => {
  const feed = await openSlowly(page);
  expect(
    (await jumps(page, { ms: 4000, pause: 500, step: -50 })).found,
  ).toEqual([]);
  expect(feed.newer()).toBeGreaterThan(0);
});

test("a fling keeps the text in place while newer days load above", async ({
  isMobile,
  page,
}) => {
  test.skip(!isMobile, "Only iOS drops the position that a page sets.");
  const feed = await openSlowly(page, 500);
  const fling = await jumps(page, { fling: true, ms: 4000, step: -30 });
  expect(fling.found).toEqual([]);
  expect(feed.newer()).toBeGreaterThan(0);
  // The days that loaded meanwhile take their place once the page stops, and
  // the text still does not move.
  const rest = await jumps(page, { ms: 1500, step: 0 });
  expect(rest.found).toEqual([]);
  expect(rest.height).toBeGreaterThan(fling.height);
});

test("the text follows the scroll while older days load below", async ({
  page,
}) => {
  await openSlowly(page);
  expect((await jumps(page, { ms: 3000, step: 50 })).found).toEqual([]);
});

test("newer days that load at the very top do not push the page down", async ({
  page,
}) => {
  const feed = await openSlowly(page, 3000);
  const scroller = page.locator("[data-app-container]");
  await scroller.evaluate((element) => {
    element.scrollTop = 0;
  });
  // Every row at the top has its content, so only new rows can move it.
  const date = await page
    .locator('[data-index="0"] [data-journal-day]')
    .getAttribute("data-journal-day");
  const day = page.locator(`[data-journal-day="${date}"]`);
  await expect(day.locator("[contenteditable=true]")).toBeVisible();
  expect(feed.newer()).toBe(0);
  const top = await day.evaluate((row) => row.getBoundingClientRect().top);
  await expect.poll(feed.newer).toBeGreaterThan(0);
  await expect
    .poll(() => scroller.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  await expect
    .poll(() =>
      day.evaluate((row, top) => {
        const moved = row.getBoundingClientRect().top - top;
        return Math.abs(moved) < 2 ? "in place" : `moved ${moved}`;
      }, top),
    )
    .toBe("in place");
});
