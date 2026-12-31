import { tableRow } from "@acme/document/fixtures";
import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  block,
  createNote,
  openNote,
  pointsTo,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { pageEditor } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

/** Open an address, and return how much moved by itself on the way. */
async function open(page: Page, address: string) {
  await page.goto(address);
  await expect(pageEditor(page).first()).toBeEditable();
  // The browser measures this: 0 is nothing, and 1 is the whole screen.
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new PerformanceObserver((moves) =>
          resolve(
            moves
              .getEntries()
              .reduce((sum, move) => sum + Reflect.get(move, "value"), 0),
          ),
        ).observe({ buffered: true, type: "layout-shift" });
        setTimeout(resolve, 100, 0);
      }),
  );
}

// Less than 0.01, because a slow computer can draw half of the header first.
test("nothing moves while the journal, a day or a page loads", {
  tag: "@computer",
}, async ({ page }) => {
  const { documentId } = await createNote(page, "Garden");
  await openNote(page, [
    block("heading", "Plan", { props: { level: 2 } }),
    block("table", {
      rows: [tableRow("Morning", "Evening"), tableRow("Water", "Read")],
      type: "tableContent",
    }),
    block("codeBlock", "const beds = 4;"),
    block("referenceCard", undefined, { props: pointsTo({ documentId }) }),
    block("paragraph", "The last line"),
  ]);
  const note = page.url();
  expect(await open(page, note)).toBeLessThan(0.01);
  expect(await open(page, `${home}/journal`)).toBeLessThan(0.01);
  expect(await open(page, `${home}/journal/2020-01-26`)).toBeLessThan(0.01);
});
