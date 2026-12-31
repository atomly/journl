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
  await page.goto(`${home}/journal/2018-10-14`);
  await expect(journalEditor(page, "2018-10-14")).toBeEditable();
  await journalEditor(page, "2018-10-14").hover();
  await page.mouse.wheel(0, -600);
  const line = journalEditor(page, "2018-10-16").locator("p").first();
  await expect(line).toBeInViewport({ ratio: 1 });
  const newer = page.locator('[data-journal-day="2018-10-22"]');
  await expect(newer).toHaveCount(0);

  load();
  await expect(newer).toBeAttached();
  await expect(line).toBeInViewport({ ratio: 1 });
});
