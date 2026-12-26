import type { Locator, Page } from "@playwright/test";
import type { Editor } from "@tiptap/core";
import { browserFixture } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";

// Whether a note can be edited must not change where its writing is.
test.use({ otherOwner: true });

const date = browserFixture.blockTypesDate;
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
      return [...day.querySelectorAll<HTMLElement>(parts)].map(
        (part, index) => {
          const { height, width, x, y } = part.getBoundingClientRect();
          const box = [x - left, y - top, width, height].map(Math.round);
          return `${index} ${part.dataset.betterEditorBody ?? part.localName}: ${box}`;
        },
      );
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
  await page.goto(`/journal/${date}`);
  await drawn(page);
  // The card at the end grows when its preview arrives.
  const blocks = await watch(
    day(page),
    "[data-better-editor-body]:not([data-better-editor-body='referenceCard']), td",
  );
  answer();
  await expect(journalEditor(page, date)).toBeEditable();
  expect(await blocks.evaluate((watched) => watched.moved())).toEqual([]);
});

test("no block moves when a day stops or starts being editable", async ({
  page,
}) => {
  await page.goto(`/journal/${date}`);
  const editor = journalEditor(page, date);
  await expect(editor).toBeEditable();
  await drawn(page);
  await expect(day(page).locator(".content-reference-source")).toContainText(
    "Journal entry",
  );
  const blocks = await watch(day(page), "[data-better-editor-body], td");
  const body = day(page).locator(".better-editor-tiptap");
  for (const editable of [false, true]) {
    await body.evaluate((root, editable) => {
      (root as HTMLElement & { editor: Editor }).editor.setEditable(editable);
    }, editable);
    await expect(body).toHaveAttribute("contenteditable", String(editable));
    await blocks.evaluate((watched) => watched.nextFrame());
  }
  expect(await blocks.evaluate((watched) => watched.moved())).toEqual([]);
});
