import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  expectSaved,
  journalEditor,
  test,
} from "~/testing/browser/fixtures";
import { callApi } from "~/testing/browser/workspaces";
import { pageEditor, pickEntryAction } from "~/testing/browser/writing";

const workspace = browserFixture.workspaces.owner;
const home = `/w/${workspace}`;

const button = (page: Page) =>
  page.getByRole("button", { exact: true, name: "Page actions" });
const item = (page: Page, name: string) =>
  page.getByRole("menuitem", { exact: true, name });

/** Open a new page, inside a new folder. */
async function openPage(page: Page, title: string, folderName: string) {
  const folder = await callApi(
    page,
    "tree.createFolder",
    { destination: { parent_node_id: null }, name: folderName },
    workspace,
  );
  const created = await callApi(
    page,
    "tree.createPage",
    { destination: { parent_node_id: folder.node_id }, title },
    workspace,
  );
  await page.goto(`${home}/pages/${created.page.id}`);
  await expect(pageEditor(page)).toBeEditable();
  return created.page;
}

test("the menu beside a page's title explores and deletes that page", async ({
  page,
}) => {
  const { id } = await openPage(page, "Pots", "Shed");
  await button(page).click();
  await item(page, "Explore this note").click();
  await expect(
    page.getByRole("navigation", { name: "Exploration trail" }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(`${home}/pages/${id}`);

  await button(page).click();
  await item(page, "Delete page").click();
  const question = page.getByRole("dialog", { name: "Delete Page" });
  await expect(question).toContainText('"Pots"');
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toHaveCount(0);
  await button(page).click();
  await item(page, "Delete page").click();
  await question.getByRole("button", { exact: true, name: "Delete" }).click();
  await expect(page).toHaveURL(`${home}/journal`);
});

test("the menu beside a date explores that day, and the date stays on one line", async ({
  isMobile,
  page,
}) => {
  const date = `2097-09-${isMobile ? "22" : "23"}`;
  await page.goto(`${home}/journal/${date}`);
  const day = page.locator(`[data-journal-day="${date}"]`);
  const editor = journalEditor(page, date);
  await expect(editor).toBeEditable();
  const title = day.getByRole("heading", { level: 2 });
  const place = () => title.evaluate((e) => e.getBoundingClientRect().toJSON());
  const before = await place();
  const lines = await title.evaluate(
    (e) => e.clientHeight / Number.parseFloat(getComputedStyle(e).lineHeight),
  );
  expect(Math.round(lines)).toBe(1);

  await editor.fill("Sowed the beans");
  await expectSaved(page);
  await expect(
    day.getByRole("button", { exact: true, name: "Entry actions" }),
  ).toBeVisible();
  expect(await place()).toEqual(before);

  await pickEntryAction(page, date, "Explore this note");
  await expect(page).toHaveURL(/\/explore\/notes\//);
});

test.describe("an account without a plan", () => {
  test.use({ journalPagination: true });

  test("sees the offer to upgrade in the header, except on a phone", async ({
    isMobile,
    page,
  }) => {
    await page.goto(`/w/${browserFixture.workspaces.paginationOwner}/pages`);
    const offer = page
      .locator("header")
      .getByRole("button", { includeHidden: true, name: /Upgrade/ });
    await expect(offer).toHaveCount(1);
    await expect(offer).toBeVisible({ visible: !isMobile });
  });
});
