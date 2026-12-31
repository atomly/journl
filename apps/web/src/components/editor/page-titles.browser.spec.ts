import type { Page } from "@playwright/test";
import { createNote } from "~/testing/browser/document-writer";
import {
  expect,
  expectSaved,
  requests,
  test,
} from "~/testing/browser/fixtures";
import { pageEditor } from "~/testing/browser/writing";

const titleOf = (page: Page) => page.getByPlaceholder("New page");

/** The Pages list of the workspace that a note is in. */
const listOf = ({ url }: { url: string }) => url.replace(/\/[^/]+$/, "");

/** The row of a page in the Pages list. The sidebar has its name too. */
const rowOf = (page: Page, note: { url: string }) =>
  page
    .getByRole("table", { name: "Pages" })
    .getByRole("row")
    .filter({ has: page.locator(`a[href="${note.url}"]`) });

async function openTitle(page: Page, note: { url: string }) {
  await page.goto(note.url);
  await expect(pageEditor(page)).toBeEditable();
  return titleOf(page);
}

test("a title typed offline is saved after the tab closed, even if nobody opens the page", {
  tag: "@computer",
}, async ({ context, page }) => {
  const note = await createNote(page, "Packing");
  const title = await openTitle(page, note);
  await context.setOffline(true);
  await title.fill("Packing for Lisbon");
  await page.close({ runBeforeUnload: false });
  await context.setOffline(false);

  const other = await context.newPage();
  await other.goto(listOf(note));
  await expect(rowOf(other, note).getByRole("link")).toHaveText(
    "Packing for Lisbon",
  );
});

test("a rename shows in the sidebar of another tab that has the page open", async ({
  context,
  isMobile,
  page,
}) => {
  test.skip(isMobile, "The sidebar is closed on a phone");
  const note = await createNote(page, "Lisbon");
  await openTitle(page, note);
  const other = await context.newPage();
  const title = await openTitle(other, note);
  await title.fill("Trip to Lisbon");
  await expectSaved(other);
  await expect(titleOf(page)).toHaveValue("Trip to Lisbon");
  // And by its address: other pages can have the same name.
  await expect(
    page
      .locator('[data-slot="sidebar"]')
      .getByRole("link", { exact: true, name: "Trip to Lisbon" })
      .and(page.locator(`[href="${note.url}"]`)),
  ).toBeVisible();
});

test("a title that is typed while the text is saved needs one request", async ({
  page,
}) => {
  const note = await createNote(page, "Lisbon");
  const title = await openTitle(page, note);
  let renames = 0;
  page.on("request", (request) => {
    if (requests.renames.test(request.url())) renames++;
  });
  await pageEditor(page).pressSequentially("Tram 28");
  await title.fill("Trip to Lisbon");
  await expectSaved(page);
  await page.reload();
  await expect(title).toHaveValue("Trip to Lisbon");
  await expect(pageEditor(page)).toContainText("Tram 28");
  expect(renames).toBe(1);
});
