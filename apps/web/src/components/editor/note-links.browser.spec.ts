import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  focusNewPageEditor,
  observePageErrors,
  test,
} from "~/testing/browser/fixtures";

type Workspace = { id: string; isOriginal: boolean; name: string };

async function call(
  page: Page,
  path: string,
  input?: unknown,
  workspaceId: string = browserFixture.owner,
) {
  const url = `/api/trpc/${path}`;
  const headers = { "x-workspace-id": workspaceId };
  const response = await (input
    ? page.request.post(url, { data: { json: input }, headers })
    : page.request.get(url, { headers }));
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).result.data.json;
}

const addPage = (page: Page, title: string, workspaceId?: string) =>
  call(
    page,
    "tree.createPage",
    { destination: { parent_node_id: null }, title },
    workspaceId,
  );

const menu = (page: Page) =>
  page.getByRole("listbox", { name: "Link to a note" });

/** Titles of this run only, so that other tests can add notes meanwhile. */
const unique = () => `q${crypto.randomUUID().slice(0, 8)}`;

test.beforeEach(async ({ page }) => {
  await page.goto(`/w/${browserFixture.owner}/journal`);
  await createPageFromSidebar(page);
  await focusNewPageEditor(page.locator(".better-editor-tiptap"));
});

test.afterEach(async ({ page }) => {
  const list: Workspace[] = await call(page, "workspace.list");
  for (const { id, isOriginal, name } of list)
    if (!isOriginal) await call(page, "workspace.remove", { id, name });
});

test("typing @ finds a page by its name and leaves a link that survives a reload", async ({
  page,
}) => {
  const errors = await observePageErrors(page);
  const word = unique();
  await addPage(page, `${word} balcony`);
  await addPage(page, `${word} basil`);
  const editor = page.locator(".better-editor-tiptap");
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
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeHidden();
  const link = editor.locator(".content-reference");
  await expect(link).toHaveText(`${word} balcony`);
  await editor.pressSequentially("today");
  await expect(editor).toHaveText(`See ${word} balcony today`);
  await expect(page.locator("[data-save-status]")).toContainText("Saved");

  await page.reload();
  await expect(editor).toHaveText(`See ${word} balcony today`);
  await link.click();
  const preview = page.locator(".content-reference-preview");
  await expect(preview.locator(".content-reference-home")).toHaveCount(0);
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
  const editor = page.locator(".better-editor-tiptap");
  await editor.pressSequentially(`@${word}`);
  await page.keyboard.press("Enter");
  await expect(editor.locator(".content-reference")).toHaveText(word);
  await expect(editor.locator("[data-block-id]")).toHaveCount(1);
});

test("a list that is still refreshing gives the note that is selected", async ({
  page,
}) => {
  for (let index = 0; index < 2; index++) await addPage(page, unique());
  const editor = page.locator(".better-editor-tiptap");
  await editor.pressSequentially("@");
  await expect(menu(page).getByText("Recent")).toBeVisible();
  await page.keyboard.press("Escape");
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(/references\.searchTargets/, async (route) => {
    await held;
    await route.continue();
  });
  await editor.pressSequentially(" @");
  await page.keyboard.press("ArrowDown");
  const second = menu(page).getByRole("option").nth(1);
  await expect(second).toHaveAttribute("aria-selected", "true");
  const title = await second.locator("span").first().innerText();
  await page.keyboard.press("Enter");
  await expect(editor.locator(".content-reference")).toHaveText(title);
  answer();
});

test("the search widens to every workspace, and the preview names another one", async ({
  page,
}) => {
  const word = unique();
  const work: Workspace = await call(page, "workspace.create", {
    icon: "BriefcaseBusiness",
    name: "Work",
  });
  await addPage(page, `${word} backlog`, work.id);
  await page.reload();
  const editor = page.locator(".better-editor-tiptap");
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
  const link = editor.locator(".content-reference");
  await expect(link).toHaveText(`${word} backlog`);

  await editor.pressSequentially("@");
  await expect(
    menu(page).getByRole("option", { name: "Search all workspaces" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();

  await link.click();
  const preview = page.locator(".content-reference-preview");
  await expect(preview.locator(".content-reference-home")).toHaveText("Work");
  await preview.getByRole("link", { name: "Open source" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${work.id}/pages/`));
});

test("an @ in ordinary text stays text", async ({ page }) => {
  const editor = page.locator(".better-editor-tiptap");
  await editor.pressSequentially("me@example.com");
  await expect(menu(page)).toBeHidden();
  await editor.pressSequentially(" @");
  await expect(menu(page).getByText("Recent")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await editor.pressSequentially("sam ");
  await expect(menu(page)).toBeHidden();
  // Nothing has this name, so a space ends the search.
  const word = unique();
  await editor.pressSequentially(`@${word}`);
  await expect(page.getByText(`matches “${word}”`)).toBeVisible();
  await editor.pressSequentially(" ");
  await expect(page.getByText(`matches “${word}”`)).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(editor.locator("[data-block-id]")).toHaveCount(2);
  await expect(editor).toContainText(`me@example.com @sam @${word}`);
});

test("the toolbar searches for the selected words", async ({
  page,
  isMobile,
}) => {
  const word = unique();
  await addPage(page, `${word} balcony`);
  const editor = page.locator(".better-editor-tiptap");
  await editor.pressSequentially(isMobile ? "See " : `See ${word}`);
  if (!isMobile)
    for (const _ of word) await page.keyboard.press("Shift+ArrowLeft");
  await page
    .getByRole("button", { exact: true, name: "Link to a note" })
    .click();
  if (isMobile) await editor.pressSequentially(word);
  await menu(page)
    .getByRole("option", { name: `${word} balcony` })
    .click();
  await expect(editor.locator(".content-reference")).toHaveText(
    `${word} balcony`,
  );
  await expect(editor).toBeFocused();
  await expect(editor).toHaveText(`See ${word} balcony `);
  if (isMobile)
    await page.getByRole("button", { exact: true, name: "Undo" }).click();
  else await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).toHaveText(`See @${word}`);
  await expect(menu(page)).toBeHidden();
});

test("the list stays on the screen", async ({ page, isMobile }) => {
  for (let index = 0; index < 5; index++)
    await addPage(page, `${unique()} with a very long name that has to be cut`);
  const editor = page.locator(".better-editor-tiptap");
  for (let index = 0; index < 18; index++) await editor.press("Enter");
  await editor.pressSequentially("@");
  await expect(menu(page).getByText("Recent")).toBeVisible();
  const caret = () =>
    editor
      .locator(".suggestion")
      .evaluate((element) => element.getBoundingClientRect().toJSON());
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
