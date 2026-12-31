import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

test("a journal entry can be edited at once, without asking for its document", async ({
  page,
}) => {
  const reads: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/document\.|getByDate/.test(pathname)) reads.push(pathname);
  });
  const live = page.waitForResponse("**/api/collaboration/events?*");
  await page.goto(`${home}/journal/2020-01-31`);
  const row = page.locator('[data-journal-day="2020-01-31"]');
  const editor = row.getByRole("textbox", { name: "Document editor" });
  await expect(editor).toBeEditable();
  await expect(editor).toHaveText("Pagination entry 1");
  await expect(row.locator("[data-editor-skeleton-body]")).toHaveCount(0);
  // The page connects last, so any request for the day is out by now.
  await live;
  expect(reads).toEqual([]);
});

test("clicking the blank space of an empty day starts writing", async ({
  page,
}) => {
  await page.goto(`${home}/journal/2019-06-15`);
  const entry = page.locator('[data-journal-day="2019-06-15"]');
  const editor = entry.getByRole("textbox");
  await expect(editor).toHaveAttribute("contenteditable", "true");
  const box = await entry.boundingBox();
  if (!box) throw new Error("The entry is not visible");
  // Below the only line of the editor, in the padding of the entry.
  await entry.click({ position: { x: 15, y: box.height - 15 } });
  await expect(editor).toBeFocused();
});
