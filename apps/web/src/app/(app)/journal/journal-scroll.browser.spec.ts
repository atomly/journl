import { browserFixture } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.scrollOwner}`;

test.use({ journalScroll: true });

test("the line being read stays on screen while newer days load above it", {
  tag: "@computer",
}, async ({ page }) => {
  let load = () => {};
  const held = new Promise<void>((resolve) => {
    load = resolve;
  });
  // Newer days load as soon as someone scrolls up. Hold them back.
  await page.route(/journal\.getFeed.*after/, async (route) => {
    await held;
    await route.continue();
  });
  const newer = page.waitForResponse(/journal\.getFeed.*after/);
  await page.goto(`${home}/journal/2018-10-14`);
  const opened = journalEditor(page, "2018-10-14");
  await expect(opened).toBeEditable();
  await opened.hover();
  await page.mouse.wheel(0, -100);
  const line = opened.locator("p").first();
  await expect(line).toBeInViewport({ ratio: 1 });

  load();
  await newer;
  await expect(page.locator("[data-journal-day]").first()).toBeAttached();
  await expect(line).toBeInViewport({ ratio: 1 });
});
