import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  expectSaved,
  journalEditor,
  test,
} from "~/testing/browser/fixtures";
import { addPages, callApi } from "~/testing/browser/workspaces";
import {
  expectPanelOpen,
  pageEditor,
  pickEntryAction,
} from "~/testing/browser/writing";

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

test("the menu beside a page's title explores, moves and deletes that page", async ({
  isMobile,
  page,
}) => {
  // The page moves by the name of its folder, so each run has names of its own.
  const suffix = `${isMobile ? "phone" : "computer"} ${crypto.randomUUID().slice(0, 8)}`;
  const shelf = `Shelf on a ${suffix}`;
  await addPages(page, workspace, [[shelf, []]]);
  const title = `Pots on a ${suffix}`;
  const { document_id, id } = await openPage(page, title, `Shed ${suffix}`);
  const address = `${home}/pages/${id}`;

  await button(page).click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "Explore this note",
    "Move to…",
    "Delete page",
  ]);
  await item(page, "Explore this note").click();
  await expect(page).toHaveURL(`${home}/explore/notes/${document_id}`);
  // The address changes before the page is there. Leaving earlier cancels its
  // request, and Next.js then loads Explore over the next page.
  await expect(
    page.getByRole("navigation", { name: "Exploration trail" }),
  ).toBeVisible();
  await page.goto(address);

  await button(page).click();
  await item(page, "Move to…").click();
  await expectPanelOpen(page.getByRole("dialog", { name: /^Move / }));
  const places = page.getByRole("listbox", { name: "Places" });
  await expect(
    places.getByRole("option", { name: `Shed ${suffix} Here now` }),
  ).toBeDisabled();
  await places.getByRole("option", { exact: true, name: shelf }).click();
  await expect(page.locator('[data-slot="toast"]')).toContainText(
    `Moved to ${shelf}`,
  );
  await expect(page).toHaveURL(address);
  // The menu knows the new place.
  await button(page).click();
  await item(page, "Move to…").click();
  await expectPanelOpen(page.getByRole("dialog", { name: /^Move / }));
  await expect(
    places.getByRole("option", { name: `${shelf} Here now` }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(places).toHaveCount(0);

  await button(page).click();
  await item(page, "Delete page").click();
  const question = page.getByRole("dialog", { name: "Delete Page" });
  await expect(question).toContainText(`"${title}"`);
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toHaveCount(0);
  await expect(button(page)).toBeFocused();
  await button(page).click();
  await item(page, "Delete page").click();
  await question.getByRole("button", { exact: true, name: "Delete" }).click();
  await expect(page).toHaveURL(`${home}/journal`);
});

test("the menu beside a title works with the keyboard", async ({
  isMobile,
  page,
}) => {
  await openPage(page, "Seeds", `Keys ${isMobile ? "phone" : "computer"}`);
  await button(page).focus();
  await page.keyboard.press("Enter");
  await expect(item(page, "Explore this note")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(item(page, "Delete page")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(button(page)).toBeFocused();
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
