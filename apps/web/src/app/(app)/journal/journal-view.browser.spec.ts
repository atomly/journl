import { expect, test } from "~/testing/browser/fixtures";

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
    if (new URL(request.url()).pathname.includes("journalCollaboration.sync"))
      reads++;
  });
  const pattern = "**/api/trpc/*journalCollaboration.open*";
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
