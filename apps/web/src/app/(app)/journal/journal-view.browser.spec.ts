import { expect, observePageErrors, test } from "~/testing/browser/fixtures";

test.use({ journalPagination: true });

test("a journal entry opens its date and keeps the saved writing visible", async ({
  page,
}) => {
  await page.goto("/journal");
  await expect(
    page.getByText("Pagination entry 1", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "January 31, 2020" }).click();
  await expect(page).toHaveURL(/\/journal\/2020-01-31$/);
  await expect(
    page.getByText("Pagination entry 1", { exact: true }),
  ).toBeVisible();
});

test("the journal shows saved writing without a second shimmer while sessions open", async ({
  page,
}) => {
  const errors = await observePageErrors(page);
  let reads = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("document.sync")) reads++;
  });
  const pattern = "**/api/trpc/*journal.open*";
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pattern, async (route) => {
    await waiting;
    await route.continue();
  });
  const opening = page.waitForRequest(pattern);
  const row = page.locator('[data-journal-day="2020-01-31"]');
  const body = row.locator(".better-editor-tiptap");
  const offset = () =>
    row
      .locator("[data-editor-heading]")
      .evaluate((heading) => heading.getBoundingClientRect().top);
  let top: number;
  try {
    await page.goto("/journal");
    await opening;
    await expect(body).toHaveText("Pagination entry 1");
    await expect(body).toHaveAttribute("contenteditable", "false");
    await expect(
      page.locator("[data-journal-entry] [data-editor-skeleton-body]"),
    ).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    top = await offset();
  } finally {
    release();
  }
  await expect(body).toHaveAttribute("contenteditable", "true");
  await expect(body).toHaveText("Pagination entry 1");
  expect(await offset()).toBeCloseTo(top, 0);
  expect(reads).toBe(0);
  expect(errors).toEqual([]);
});

test("clicking the blank space of an empty day starts writing", async ({
  page,
}) => {
  await page.goto("/journal/2019-06-15");
  const entry = page.locator('[data-journal-day="2019-06-15"]');
  const editor = entry.locator(".better-editor-tiptap");
  await expect(editor).toHaveAttribute("contenteditable", "true");
  const box = await entry.boundingBox();
  if (!box) throw new Error("The entry is not visible");
  // Below the only line of the editor, in the padding of the entry.
  await entry.click({ position: { x: 15, y: box.height - 15 } });
  await expect(editor).toBeFocused();
});
