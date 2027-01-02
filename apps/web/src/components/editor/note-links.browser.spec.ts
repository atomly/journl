import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  focusNewPageEditor,
  observePageErrors,
  test,
} from "~/testing/browser/fixtures";
import { callApi, removeAddedWorkspaces } from "~/testing/browser/workspaces";
import { lines, pageEditor, saveStatus } from "~/testing/browser/writing";

const addPage = (
  page: Page,
  title: string,
  workspaceId: string = browserFixture.workspaces.owner,
) =>
  callApi(
    page,
    "tree.createPage",
    { destination: { parent_node_id: null }, title },
    workspaceId,
  );

const menu = (page: Page) =>
  page.getByRole("listbox", { name: "Link to a note" });

/** Titles of this run only, so that other tests can add notes meanwhile. */
const unique = () => `q${crypto.randomUUID().slice(0, 8)}`;

/** Holds the answers of the search back, until one of these lets them go. */
async function holdSearch(page: Page) {
  const { promise, resolve } = Promise.withResolvers<"answer" | "fail">();
  await page.route(/references\.searchTargets/, async (route) => {
    if ((await promise) === "fail") await route.abort();
    else await route.continue();
  });
  return { answer: () => resolve("answer"), fail: () => resolve("fail") };
}

test.beforeEach(async ({ page }) => {
  await page.goto(`/w/${browserFixture.workspaces.owner}/journal`);
  await createPageFromSidebar(page);
  await focusNewPageEditor(pageEditor(page));
});

test.afterEach(async ({ page }) => {
  await removeAddedWorkspaces(page);
});

test("typing @ finds a page by its name and leaves a link that survives a reload", async ({
  isMobile,
  page,
}) => {
  const errors = await observePageErrors(page);
  const word = unique();
  await addPage(page, `${word} balcony`);
  await addPage(page, `${word} basil`);
  const editor = pageEditor(page);
  await editor.pressSequentially("See @");
  await expect(menu(page).getByText("Recent")).toBeVisible();
  await editor.pressSequentially(word);
  const options = menu(page).getByRole("option");
  await expect(options).toHaveText([`${word} basil`, `${word} balcony`]);
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowUp");
  await expect(options.last()).toHaveAttribute("aria-selected", "true");
  await expect(editor).toHaveAttribute(
    "aria-activedescendant",
    (await options.last().getAttribute("id")) ?? "",
  );
  await options.last().click();
  await expect(menu(page)).toBeHidden();
  const link = editor.locator("a");
  await expect(link).toHaveText(`${word} balcony`);
  await expect(editor).toBeFocused();
  // Undo brings back what was typed. The list opens again for the next @.
  if (isMobile)
    await page.getByRole("button", { exact: true, name: "Undo" }).click();
  else await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).toHaveText(`See @${word}`);
  await expect(menu(page)).toBeHidden();
  for (const _ of `@${word}`) await page.keyboard.press("Backspace");
  await editor.pressSequentially(`@${word}`);
  await expect(options).toHaveCount(2);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeHidden();
  await expect(link).toHaveText(`${word} balcony`);
  await editor.pressSequentially("today");
  await expect(editor).toHaveText(`See ${word} balcony today`);
  await expect(saveStatus(page)).toContainText("Saved");

  await page.reload();
  await expect(editor).toHaveText(`See ${word} balcony today`);
  await link.click();
  const preview = page.getByRole("dialog");
  await expect(preview).not.toContainText("Personal");
  await preview.getByRole("link", { name: "Open source" }).click();
  await expect(
    page.getByRole("textbox", { exact: true, name: "New page" }),
  ).toHaveValue(`${word} balcony`);
  expect(errors).toEqual([]);
});

test("Enter right after typing picks the note that was typed", async ({
  page,
}) => {
  const word = unique();
  await addPage(page, word);
  const editor = pageEditor(page);
  await editor.pressSequentially(`@${word}`);
  await page.keyboard.press("Enter");
  await expect(editor.locator("a")).toHaveText(word);
  await expect(lines(editor)).toHaveCount(1);
});

test("Enter before the answer widens the search if the answer is empty", async ({
  page,
}) => {
  const word = unique();
  const work = await callApi(page, "workspace.create", {
    icon: "BriefcaseBusiness",
    name: "Work",
  });
  await addPage(page, `${word} backlog`, work.id);
  await page.reload();
  const editor = pageEditor(page);
  await editor.click();
  const search = await holdSearch(page);
  await editor.pressSequentially(`@${word}`);
  await page.keyboard.press("Enter");
  search.answer();
  await expect(
    menu(page).getByRole("option", { name: `${word} backlog Work` }),
  ).toHaveAttribute("aria-selected", "true");
});

test("Enter before the answer starts a new line if there is nothing to pick", async ({
  page,
}) => {
  const word = unique();
  const editor = pageEditor(page);
  const search = await holdSearch(page);
  await editor.pressSequentially(`@${word}`);
  await page.keyboard.press("Enter");
  search.answer();
  await expect(lines(editor)).toHaveText([`@${word}`, ""]);
});

test("another key cancels an Enter that waits for the answer", async ({
  page,
}) => {
  const word = unique();
  await addPage(page, word);
  const editor = pageEditor(page);
  const search = await holdSearch(page);
  await editor.pressSequentially(`@${word}`);
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  search.answer();
  await expect(menu(page).getByRole("option", { name: word })).toBeVisible();
  await expect(editor).toHaveText(`@${word}`);
});

test("a search that fails cancels an Enter that waits for it", async ({
  page,
}) => {
  const editor = pageEditor(page);
  const search = await holdSearch(page);
  await editor.pressSequentially(`@${unique()}`);
  await page.keyboard.press("Enter");
  search.fail();
  await expect(
    page.getByText("Couldn’t load your notes. Check your connection."),
  ).toBeVisible();
  await expect(lines(editor)).toHaveCount(1);
});

test("without a connection, notes found for fewer letters go away", async ({
  context,
  page,
}) => {
  const word = unique();
  await addPage(page, `${word} balcony`);
  const editor = pageEditor(page);
  await editor.pressSequentially(`@${word}`);
  await expect(menu(page).getByRole("option")).toHaveCount(1);
  await context.setOffline(true);
  await editor.pressSequentially(" basil");
  await expect(
    page.getByText("Couldn’t load your notes. Check your connection."),
  ).toBeVisible();
  await expect(menu(page).getByRole("option")).toHaveCount(0);
});

test("a list that is still refreshing gives the note that is selected", async ({
  page,
}) => {
  for (let index = 0; index < 2; index++) await addPage(page, unique());
  const editor = pageEditor(page);
  await editor.pressSequentially("@");
  await expect(menu(page).getByText("Recent")).toBeVisible();
  await page.keyboard.press("Escape");
  const search = await holdSearch(page);
  await editor.pressSequentially(" @");
  await page.keyboard.press("ArrowDown");
  const second = menu(page).getByRole("option").nth(1);
  await expect(second).toHaveAttribute("aria-selected", "true");
  const title = await second.locator("span").first().innerText();
  await page.keyboard.press("Enter");
  await expect(editor.locator("a")).toHaveText(title);
  search.answer();
});

test("the search widens to every workspace, and the preview names another one", async ({
  page,
}) => {
  const word = unique();
  const work = await callApi(page, "workspace.create", {
    icon: "BriefcaseBusiness",
    name: "Work",
  });
  await addPage(page, `${word} backlog`, work.id);
  await page.reload();
  const editor = pageEditor(page);
  await editor.click();
  await editor.pressSequentially(`@${word}`);
  await expect(
    page.getByText(`Nothing in Personal matches “${word}”`),
  ).toBeVisible();
  // The only row is the one that widens the search.
  await page.keyboard.press("Enter");
  await expect(
    menu(page).getByRole("option", { name: `${word} backlog Work` }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    menu(page).getByRole("option", { name: "Only search Personal" }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  const link = editor.locator("a");
  await expect(link).toHaveText(`${word} backlog`);

  await editor.pressSequentially("@");
  await expect(
    menu(page).getByRole("option", { name: "Search all workspaces" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();

  await link.click();
  const preview = page.getByRole("dialog");
  await expect(preview.getByText("Work", { exact: true })).toBeVisible();
  await preview.getByRole("link", { name: "Open source" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${work.id}/pages/`));
});

test("the list stays on the screen", async ({ page, isMobile }) => {
  for (let index = 0; index < 5; index++)
    await addPage(page, `${unique()} with a very long name that has to be cut`);
  const editor = pageEditor(page);
  for (let index = 0; index < 18; index++) await editor.press("Enter");
  await editor.pressSequentially("@");
  await expect(menu(page).getByText("Recent")).toBeVisible();
  const caret = () =>
    editor.evaluate(() =>
      getSelection()?.getRangeAt(0).getBoundingClientRect().toJSON(),
    );
  const size = page.viewportSize() ?? { height: 0, width: 0 };
  await expect(async () => {
    const list = await menu(page).evaluate((element) =>
      element.parentElement?.getBoundingClientRect().toJSON(),
    );
    const at = await caret();
    expect(list.top).toBeGreaterThanOrEqual(0);
    expect(list.bottom).toBeLessThanOrEqual(size.height);
    expect(list.left).toBeGreaterThanOrEqual(0);
    expect(list.right).toBeLessThanOrEqual(size.width);
    expect(list.top >= at.bottom || list.bottom <= at.top).toBe(true);
    if (isMobile) expect(size.height - list.bottom).toBe(8);
  }).toPass();
});
