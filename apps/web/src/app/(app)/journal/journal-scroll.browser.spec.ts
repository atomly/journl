import type { Page } from "@playwright/test";
import { expect, test } from "~/testing/browser/fixtures";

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
  await page.goto(`/journal/${DAY}`);
  await page.locator(`[data-journal-day="${DAY}"]`).waitFor();
  // The reader takes over, so the page no longer returns to the opened day.
  await page.evaluate(() => window.dispatchEvent(new Event("wheel")));
  return { newer: () => newer };
}

/**
 * Scroll by `step` in every frame, and report each time the text moved by
 * anything else.
 */
async function jumps(
  page: Page,
  { ms, pause = 0, step }: { ms: number; pause?: number; step: number },
) {
  return page.evaluate(
    async ({ ms, pause, step }) => {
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
      const start = performance.now();
      let asked = 0;
      let before = await frame();
      while (performance.now() - start < ms) {
        const at = performance.now() - start;
        // Stopping between flings lets the page settle, as a reader would.
        if (step && at % (500 + pause) < 500) {
          const from = scroller.scrollTop;
          scroller.scrollBy(0, step);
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
      return found;
    },
    { ms, pause, step },
  );
}

for (const anchoring of [true, false])
  test.describe(
    anchoring
      ? "the browser's own anchoring"
      : "no anchoring, as in Safari before 27",
    () => {
      test.beforeEach(async ({ page }) => {
        if (anchoring) return;
        await page.addInitScript(() => {
          const supports = CSS.supports.bind(CSS);
          CSS.supports = (...query: [string, string?]) =>
            query[0] !== "overflow-anchor" &&
            (query[1] === undefined
              ? supports(query[0])
              : supports(query[0], query[1]));
          const style = document.createElement("style");
          style.textContent = "* { overflow-anchor: none !important; }";
          document.addEventListener("DOMContentLoaded", () =>
            document.head.append(style),
          );
        });
      });

      test("an old day stays in place while the days around it load", async ({
        page,
      }) => {
        const feed = await openSlowly(page);
        expect(await jumps(page, { ms: 3000, step: 0 })).toEqual([]);
        expect(feed.newer()).toBeGreaterThan(0);
      });

      test("the text follows the scroll while newer days load above", async ({
        page,
      }) => {
        const feed = await openSlowly(page);
        expect(await jumps(page, { ms: 4000, pause: 500, step: -50 })).toEqual(
          [],
        );
        expect(feed.newer()).toBeGreaterThan(0);
      });

      test("the text follows the scroll while older days load below", async ({
        page,
      }) => {
        await openSlowly(page);
        expect(await jumps(page, { ms: 3000, step: 50 })).toEqual([]);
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
          .locator("[data-row]")
          .first()
          .locator("[data-journal-day]")
          .getAttribute("data-journal-day");
        const day = page.locator(`[data-journal-day="${date}"]`);
        await expect(day.locator("[contenteditable=true]")).toBeVisible();
        expect(feed.newer()).toBe(0);
        const top = await day.evaluate(
          (row) => row.getBoundingClientRect().top,
        );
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
    },
  );
