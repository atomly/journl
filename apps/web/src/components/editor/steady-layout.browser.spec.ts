import type { Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  journalEditor,
  refuseSavesLater,
  reviewRefusedEdits,
  test,
} from "~/testing/browser/fixtures";
import { lines, placeCaret } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.otherOwner}`;

// Whether a note can be edited must not change where its writing is.
test.use({ otherOwner: true });

const date = browserFixture.blockTypesDate;
/** Every block that is drawn, and the cells of tables. */
const BLOCKS =
  ":is([role=textbox], [role=document]) :is(p, h1, h2, h3, h4, h5, h6, blockquote, pre, hr, img, table, td, th, section)";
const day = (page: Page) => page.locator(`[data-journal-day="${date}"]`);

/** Pictures and fonts take their place when they load. */
async function drawn(page: Page) {
  await expect(day(page).locator("td").first()).toBeVisible();
  await expect
    .poll(() =>
      day(page)
        .getByRole("img", { name: "A picture" })
        .evaluate(
          (image) =>
            image instanceof HTMLImageElement && image.naturalWidth > 0,
        ),
    )
    .toBe(true);
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Compare the size of every block, and its place in the day, with the first
 * frame, in each frame from now on. `moved` gives all differences up to the
 * next frame. The journal scrolls to the day by itself, so that doesn't count.
 */
function watch(writing: Locator, parts: string) {
  return writing.evaluateHandle((day, parts) => {
    const boxes = () => {
      const { left, top } = day.getBoundingClientRect();
      return [...day.querySelectorAll(parts)].map((part, index) => {
        const { height, width, x, y } = part.getBoundingClientRect();
        const box = [x - left, y - top, width, height].map(Math.round);
        return `${index} ${part.localName}: ${box}`;
      });
    };
    const first = boxes();
    const moved = new Set<string>();
    const compare = () => {
      const now = boxes();
      if (now.length !== first.length)
        moved.add(`${now.length} of ${first.length} blocks`);
      else
        for (const [index, box] of now.entries())
          if (box !== first[index]) moved.add(`${first[index]} -> ${box}`);
    };
    const nextFrame = () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          compare();
          resolve();
        });
      });
    let watching = true;
    void (async () => {
      while (watching) await nextFrame();
    })();
    return {
      /** What is not in its first place right now. */
      away: () => boxes().filter((box, index) => box !== first[index]),
      async moved() {
        await nextFrame();
        await nextFrame();
        watching = false;
        return [...moved];
      },
      nextFrame,
    };
  }, parts);
}

test("no block moves while a saved day opens", async ({ page }) => {
  // The reader sees the writing before the server has answered anything else.
  let answer!: () => void;
  const reading = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/**", async (route) => {
    await reading;
    await route.continue();
  });
  await page.goto(`${home}/journal/${date}`);
  await drawn(page);
  const blocks = await watch(day(page), "[data-better-editor-body], td");
  answer();
  await expect(journalEditor(page, date)).toBeEditable();
  expect(await blocks.evaluate((watched) => watched.moved())).toEqual([]);
});

test("no block moves when a day stops or starts being editable", async ({
  page,
}) => {
  await page.goto(`${home}/journal/${date}`);
  const editor = journalEditor(page, date);
  await expect(editor).toBeEditable();
  await drawn(page);
  await expect(day(page).getByRole("article")).toContainText("Journal entry");
  const refuse = await refuseSavesLater(page);
  await placeCaret(lines(editor).filter({ hasText: /^A heading$/ }));
  await page.keyboard.type("!");
  await expect(editor.getByText("A heading!")).toBeVisible();
  const blocks = await watch(day(page), `${BLOCKS}, article`);
  // The server refuses the edit, so the note can only be read until the writer
  // gives the edit up.
  refuse();
  const editAgain = await reviewRefusedEdits(page);
  await expect(editor).toHaveCount(0);
  await expect(day(page).getByRole("document").first()).toBeVisible();
  expect(await blocks.evaluate((watched) => watched.moved())).toEqual([]);
  // Giving the edit up opens the note again, and its picture loads again.
  await editAgain();
  await expect(editor).toBeEditable();
  await expect(editor.getByText("A heading!")).toHaveCount(0);
  await expect(day(page).getByRole("article")).toContainText("Journal entry");
  await expect
    .poll(() => blocks.evaluate((watched) => watched.away()))
    .toEqual([]);
});
