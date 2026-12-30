import type { Page } from "@playwright/test";
import { createNote, renameNote } from "~/testing/browser/document-writer";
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

/** The next rename arrives, but its answer doesn't. */
function loseNextAnswer(page: Page) {
  return page.route(
    requests.renames,
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
}

/** As when the connection is back. */
const goOnline = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event("online")));

async function openTitle(page: Page, note: { url: string }) {
  await page.goto(note.url);
  await expect(pageEditor(page)).toBeEditable();
  return titleOf(page);
}

test("a title typed offline is saved after the tab closed, even if nobody opens the page", async ({
  context,
  page,
}) => {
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

test("a title whose answer got lost is saved once, with what others added and what was typed since", async ({
  page,
}) => {
  const note = await createNote(page, "Lisbon");
  const title = await openTitle(page, note);
  await loseNextAnswer(page);
  await title.fill("Trip to Lisbon");
  await expect(
    page.getByRole("button", { name: "Title not saved" }),
  ).toBeVisible();
  await renameNote(page, note, {
    replaces: "Trip to Lisbon",
    title: "Trip to Lisbon in May",
  });
  await page.route(requests.renames, (route) => route.abort());
  const offline = page.waitForEvent("requestfailed", (request) =>
    requests.renames.test(request.url()),
  );
  await title.fill("Our trip to Lisbon");
  await offline;
  await page.unroute(requests.renames);

  await page.reload();
  await expect(title).toHaveValue("Our trip to Lisbon in May");
  await expectSaved(page);
  await page.reload();
  await expect(title).toHaveValue("Our trip to Lisbon in May");
});

test("a page that nobody opened keeps the name from another device, and its list says so", async ({
  page,
}) => {
  const note = await createNote(page, "Lisbon");
  await page.goto(listOf(note));
  const row = rowOf(page, note);
  const link = row.getByRole("link", { exact: true, name: "Lisbon" });
  // The button only shows on hover or focus where there is a mouse.
  await link.focus();
  await loseNextAnswer(page);
  await row.getByRole("button", { name: /actions/i }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const input = page.getByLabel("Page title");
  await input.fill("Trip to Lisbon");
  await input.press("Enter");
  const alert = page.getByRole("alert").getByText("Title not saved.");
  await expect(alert).toBeVisible();
  await renameNote(page, note, {
    replaces: "Trip to Lisbon",
    title: "Trip to Lisbon in May",
  });

  const refused = page.waitForResponse(requests.renames);
  await goOnline(page);
  await refused;
  await expect(alert).toBeVisible();
  await expect(input).toHaveValue("Trip to Lisbon");
  // Giving up shows the name that the page has.
  await input.press("Escape");
  await expect(row.getByRole("link")).toHaveText("Trip to Lisbon in May");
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
