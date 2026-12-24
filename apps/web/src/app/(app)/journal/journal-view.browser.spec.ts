import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  observePageErrors,
  requests,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

test("a journal entry opens its date and keeps the saved writing visible", async ({
  page,
}) => {
  await page.goto(`${home}/journal`);
  await expect(
    page.getByText("Pagination entry 1", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "January 31, 2020" }).click();
  await expect(page).toHaveURL(/\/journal\/2020-01-31$/);
  await expect(
    page.getByText("Pagination entry 1", { exact: true }),
  ).toBeVisible();
});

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

test("the journal shows saved writing that can be edited, and going live does not disturb it", async ({
  page,
}) => {
  const errors = await observePageErrors(page);
  const pattern = requests.changes;
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pattern, async (route) => {
    await waiting;
    await route.continue();
  });
  const opening = page.waitForRequest(pattern);
  const live = page.waitForResponse(pattern);
  const row = page.locator('[data-journal-day="2020-01-31"]');
  const body = row.locator("[role=textbox], [role=document]");
  const offset = () =>
    row
      .locator("[data-editor-heading]")
      .evaluate((heading) => heading.getBoundingClientRect().top);
  let top: number;
  let original: Awaited<ReturnType<typeof body.elementHandle>>;
  try {
    await page.goto(`${home}/journal`);
    await opening;
    await expect(body).toHaveText("Pagination entry 1");
    await expect(body).toHaveAttribute("contenteditable", "true");
    await expect(
      page.locator("[data-journal-entry] [data-editor-skeleton-body]"),
    ).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    await row.getByRole("link", { name: "January 31, 2020" }).focus();
    await body.evaluate((element) => {
      const text = element.querySelector("p")?.firstChild;
      if (!text) throw new Error("Missing readable text");
      window.getSelection()?.setBaseAndExtent(text, 0, text, 10);
    });
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
      "Pagination",
    );
    // The entry is already editable, so Chromium moves focus into it with the
    // selection. Whatever has focus now must keep it.
    await page.evaluate(() =>
      document.activeElement?.setAttribute("data-test-focused", ""),
    );
    original = await body.elementHandle();
    top = await offset();
  } finally {
    release();
  }
  await live;
  await expect(body).toHaveAttribute("contenteditable", "true");
  await expect(body).toHaveText("Pagination entry 1");
  expect(await body.evaluate((el, before) => el === before, original)).toBe(
    true,
  );
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
    "Pagination",
  );
  await expect(page.locator("[data-test-focused]")).toBeFocused();
  expect(await offset()).toBeCloseTo(top, 0);
  expect(errors).toEqual([]);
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
