import { expect, observePageErrors, test } from "~/testing/browser/fixtures";

test.use({ journalPagination: true });

test("a journal entry opens its date and keeps the saved writing visible", async ({
  page,
}) => {
  await page.goto("/journal");
  await expect(
    page.getByText("Pagination entry 1", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Friday, January 31, 2020" }).click();
  await expect(page).toHaveURL(/\/journal\/2020-01-31$/);
  await expect(
    page.getByText("Pagination entry 1", { exact: true }),
  ).toBeVisible();
});

test("Journal keeps the shimmer until the session opens with editable content", async ({
  page,
}) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("document.sync")) reads++;
  });
  const pattern = "**/api/trpc/*journal.open*";
  await page.route(pattern, async (route) => {
    await waiting;
    await route.continue();
  });
  const opening = page.waitForRequest(pattern);
  const row = page.locator("[data-journal-entry]");
  const shimmer = row.locator("[data-editor-skeleton-body]");
  try {
    await page.goto("/journal/2020-01-31");
    await opening;
    await expect(shimmer).toBeVisible();
    await expect(row.locator("[contenteditable=true]")).toHaveCount(0);
  } finally {
    release();
  }
  const editor = row.getByRole("textbox", { name: "Document editor" });
  await expect(editor).toBeEditable();
  await expect(editor).toHaveText("Pagination entry 1");
  await expect(shimmer).toHaveCount(0);
  expect(reads).toBe(0);
});

test("Entries shows saved writing without a second shimmer while sessions open", async ({
  page,
}, info) => {
  const errors = await observePageErrors(page);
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
  const row = page.locator("[data-journal-entry]").filter({
    has: page.getByRole("link", { name: "Friday, January 31, 2020" }),
  });
  const body = row.locator(".better-editor-tiptap");
  const offset = () =>
    row
      .locator("[data-editor-heading]")
      .evaluate((heading) => heading.getBoundingClientRect().top);
  let top: number;
  let original: Awaited<ReturnType<typeof body.elementHandle>>;
  try {
    await page.goto("/journal");
    await opening;
    await expect(body).toHaveText("Pagination entry 1");
    await expect(body).toHaveAttribute("contenteditable", "true");
    await expect(
      page.locator("[data-journal-entry] [data-editor-skeleton-body]"),
    ).toHaveCount(0);
    if (info.project.name === "mobile-webkit")
      await expect(
        row.getByRole("toolbar", { name: "Editor controls" }),
      ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await row.getByRole("link", { name: "Friday, January 31, 2020" }).focus();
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
  await page.goto("/journal/2019-06-15");
  const entry = page.locator("[data-journal-entry]");
  const editor = entry.locator(".better-editor-tiptap");
  await expect(editor).toHaveAttribute("contenteditable", "true");
  const box = await entry.boundingBox();
  if (!box) throw new Error("The entry is not visible");
  // Below the only line of the editor, in the padding of the entry.
  await entry.click({ position: { x: 15, y: box.height - 15 } });
  await expect(editor).toBeFocused();
});
