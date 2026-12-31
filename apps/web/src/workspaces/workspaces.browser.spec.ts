import type { Page, Request } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  journalEditor,
  scrollPagesTo,
  test,
} from "~/testing/browser/fixtures";
import {
  addPages,
  addWorkspace,
  callApi,
  openNavigation,
  removeAddedWorkspaces,
} from "~/testing/browser/workspaces";
import {
  expectPanelOpen,
  pageEditor,
  pickEntryAction,
  saveStatus,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

/** Phones keep the sidebar in a sheet. */
const tabs = (page: Page) => page.getByRole("group", { name: "Workspaces" });
const tab = (page: Page, name: string) =>
  tabs(page).getByRole("link", { exact: true, name });
test.afterEach(async ({ page }) => {
  await removeAddedWorkspaces(page);
});

test("a new workspace has a journal of its own, and other tabs stay where they are", async ({
  page,
  context,
  isMobile,
}) => {
  const date = `2098-12-${isMobile ? "17" : "16"}`;
  const personal = `${home}/journal/${date}`;
  const other = await context.newPage();
  await other.goto(personal);
  await journalEditor(other, date).fill("Personal day");
  await expect(saveStatus(other)).toContainText("Saved");

  await page.goto(personal);
  await openNavigation(page, isMobile);
  await page.getByRole("button", { name: "Personal workspace" }).click();
  await page.getByRole("menuitem", { name: "New workspace" }).click();
  const create = page.getByRole("dialog", { name: "New workspace" });
  await create.getByRole("textbox", { name: "Name" }).fill("Garden");
  await create.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/w\/[\da-f-]{36}\/journal$/);
  await expect(page.locator("header[data-hidden]")).toContainText("Garden");
  await expect(other).toHaveURL(personal);

  await page.goto(page.url().replace("/journal", `/journal/${date}`));
  await expect(journalEditor(page, date)).toBeEditable();
  await expect(journalEditor(page, date)).toHaveText("");
  await journalEditor(page, date).fill("Garden day");
  await expect(saveStatus(page)).toContainText("Saved");
  await openNavigation(page, isMobile);
  await tab(page, "Personal").click();
  await expect(page).toHaveURL(personal);
  // Not by role: on a phone the navigation is still open over the journal.
  await expect(page.locator(`[data-journal-day="${date}"]`)).toContainText(
    "Personal day",
  );
});

test("a workspace opens at once from the keyboard, and from the header while the sidebar is closed", {
  tag: "@computer",
}, async ({ page }) => {
  const { id } = await addWorkspace(page, "Garden", "Sprout");
  await addPages(page, id, ["Seed list"]);
  const isPreload = (request: Request) =>
    request.url().includes(`/w/${id}/journal`) &&
    "next-router-prefetch" in request.headers();
  const preloaded = Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("tree.getChildrenPaginated") &&
        response.request().headers()["x-workspace-id"] === id,
    ),
    // Next.js reads a preload to its end before it uses it. A switch that starts
    // just before that end waits for the server's answer instead. In Chromium,
    // Next.js cancels the request at its end, and that counts as failed.
    Promise.race([
      page.waitForEvent("requestfinished", isPreload),
      page.waitForEvent("requestfailed", isPreload),
    ]),
  ]);
  await page.goto(`${home}/journal`);
  await expect(pageEditor(page).first()).toBeEditable();
  await preloaded;

  // The other workspace shows before the server answers.
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(
    (url) =>
      url.pathname.startsWith(`/w/${id}/`) ||
      url.pathname.startsWith("/api/trpc/"),
    async (route) => {
      await held;
      await route.continue();
    },
  );
  await page.keyboard.press("Alt+2");
  await expect(page).toHaveURL(`/w/${id}/journal`);
  await expect(page.getByRole("link", { name: "Seed list" })).toBeVisible();
  await expect(pageEditor(page)).toHaveCount(0);
  answer();
  await expect(pageEditor(page).first()).toBeEditable();

  // A narrow window closes the sidebar.
  await page.setViewportSize({ height: 1000, width: 834 });
  await page.reload();
  await page.getByRole("button", { name: /current workspace Garden/ }).click();
  const menu = page.getByRole("dialog", { name: "Workspaces" });
  await expectPanelOpen(menu);
  await menu.getByRole("button", { exact: true, name: "Personal" }).click();
  await expect(page).toHaveURL(`${home}/journal`);
});

test("a new account opens its journal in a workspace of its own", {
  tag: "@computer",
}, async ({ browser, sessions }) => {
  const context = await browser.newContext({
    storageState: await sessions.get(browserFixture.newEmail),
  });
  try {
    // Two tabs at once still make one workspace.
    const tabs = [await context.newPage(), await context.newPage()] as const;
    await Promise.all(tabs.map((tab) => tab.goto("/")));
    for (const tab of tabs) {
      await expect(tab).toHaveURL(/\/w\/[\da-f-]{36}\/journal$/);
      await expect(tab.locator("header[data-hidden]")).toContainText(
        "Personal",
      );
    }
    expect(tabs[0].url()).toBe(tabs[1].url());
  } finally {
    await context.close();
  }
});

test("workspaces are reordered, renamed and deleted", async ({
  page,
  isMobile,
}) => {
  await addWorkspace(page, "Research");
  await addWorkspace(page, "Travel", "Mountain");
  await page.goto(`${home}/pages`);
  await openNavigation(page, isMobile);
  const links = tabs(page).getByRole("link");
  await expect(links).toHaveCount(3);

  // A reload would cancel a save that is still on its way.
  const saved = page.waitForResponse(/workspace\.reorder/);
  await tab(page, "Travel").press("Alt+ArrowLeft");
  await saved;
  await page.reload();
  await openNavigation(page, isMobile);
  await expect(links.nth(1)).toHaveAccessibleName("Travel");
  await expect(links.nth(2)).toHaveAccessibleName("Research");

  await tab(page, "Research").click();
  await page.getByRole("button", { name: "Research workspace" }).click();
  await page.getByRole("menuitem", { name: "Edit workspace" }).click();
  const edit = page.getByRole("dialog", { name: "Edit workspace" });
  await edit.getByRole("textbox", { name: "Name" }).fill("Reading");
  await edit.getByRole("button", { name: "Change icon" }).click();
  const picker = page.getByRole("dialog", { name: "Choose an icon" });
  await expectPanelOpen(picker);
  await picker.getByRole("tab", { name: "Emoji" }).click();
  await picker.getByRole("combobox", { name: "Search emoji" }).fill("library");
  await picker.getByRole("gridcell", { exact: true, name: "books" }).click();
  await edit.getByRole("button", { name: "Save" }).click();
  const reading = page.getByRole("button", { name: "Reading workspace" });
  await expect(reading).toContainText("📚");

  await reading.click();
  await page.getByRole("menuitem", { name: "Delete workspace…" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete Reading?" });
  await confirm.getByRole("textbox").fill("Reading");
  await confirm.getByRole("button", { name: "Delete workspace" }).click();
  await expect(confirm).toBeHidden();
  await expect(links).toHaveCount(2);
  await expect(tab(page, "Reading")).toHaveCount(0);
});

test("a journal entry moves to the same day elsewhere, but never over another entry", async ({
  page,
  isMobile,
}) => {
  const work = await addWorkspace(page, "Work", "BriefcaseBusiness");
  const date = `2098-11-${isMobile ? "17" : "16"}`;
  const editor = journalEditor(page, date);
  const places = page.getByRole("listbox", { name: "Places" });
  await page.goto(`${home}/journal/${date}`);
  await editor.fill("Zebra");
  await pickEntryAction(page, date, "Move to workspace…");
  await places.getByRole("option", { exact: true, name: "Work" }).click();
  await expect(page).toHaveURL(`/w/${work.id}/journal/${date}`);
  await expect(editor).toHaveText("Zebra");

  await page.getByRole("button", { exact: true, name: "Undo" }).click();
  await expect(page).toHaveURL(`${home}/journal/${date}`);
  await expect(editor).toHaveText("Zebra");

  // The day in Work has writing of its own now.
  await page.goto(`/w/${work.id}/journal/${date}`);
  await editor.fill("Another day");
  await expect(saveStatus(page)).toContainText("Saved");
  await pickEntryAction(page, date, "Move to workspace…");
  await expect(
    places.getByRole("option", { name: "Personal Already has an entry" }),
  ).toBeDisabled();
});

test("a page moves to another workspace, and its old address still finds it", async ({
  page,
  isMobile,
}) => {
  const work = await addWorkspace(page, "Work", "BriefcaseBusiness");
  const { page: note } = await callApi(
    page,
    "tree.createPage",
    { destination: { parent_node_id: null }, title: "Plans" },
    browserFixture.workspaces.owner,
  );
  await page.goto(`${home}/journal`);
  await openNavigation(page, isMobile);
  const plans = page.getByRole("link", { exact: true, name: "Plans" });
  await scrollPagesTo(plans);
  await plans.hover();
  await page
    .getByRole("button", { exact: true, name: "Actions for Plans" })
    .click();
  await page.getByRole("menuitem", { name: "Move to…" }).click();
  await page
    .getByRole("listbox", { name: "Places" })
    .getByRole("option", { exact: true, name: "Work" })
    .click();
  // The journal stays open, and the message leads to the page.
  await expect(page).toHaveURL(`${home}/journal`);
  await page.getByRole("button", { exact: true, name: "Open" }).click();
  await expect(page).toHaveURL(`/w/${work.id}/pages/${note.id}`);
  await expect(page.getByPlaceholder("New page")).toHaveValue("Plans");

  await page.goto(`${home}/pages/${note.id}`);
  await expect(page).toHaveURL(`/w/${work.id}/pages/${note.id}`);
});

test("Ask Journl shows what it reads, once there is a choice", async ({
  page,
  isMobile,
}) => {
  const openAssistant = async () => {
    if (isMobile)
      await page.getByRole("button", { name: "Toggle Chat Drawer" }).click();
    await expect(
      page
        .getByRole("textbox", { exact: true, name: "Message" })
        .filter({ visible: true }),
    ).toBeEnabled();
  };
  const sources = page
    .getByRole("button", { name: /^Read from/ })
    .filter({ visible: true });
  await page.goto(`${home}/journal`);
  await openAssistant();
  await expect(sources).toHaveCount(0);

  await addWorkspace(page, "Work", "BriefcaseBusiness");
  await page.reload();
  await openAssistant();
  await expect(sources).toHaveText("All workspaces");
  await sources.click();
  await page.getByRole("menuitemcheckbox", { name: /^Personal/ }).click();
  await expect(page.getByRole("menu")).toContainText(
    "Select Personal to let Journl edit here.",
  );
  await expect(sources).toHaveText("Work");
  await expect(
    page
      .getByText("Journl can’t edit here, because Personal isn’t selected.")
      .filter({ visible: true }),
  ).toBeVisible();
  await page.getByRole("menuitemcheckbox", { name: /^Personal/ }).click();
  await expect(sources).toHaveText("All workspaces");
});

test.describe("many workspaces", () => {
  test.use({ workspaceReview: true });

  test("dots look through the groups without switching workspace", {
    tag: "@computer",
  }, async ({ page }) => {
    for (let number = 1; number <= 11; number++)
      await addWorkspace(page, `Garden ${number}`);
    await addWorkspace(page, "Last");
    const pages = `/w/${browserFixture.workspaces.workspaceOwner}/pages`;
    await page.goto(pages);
    const dots = page.getByRole("button", { name: /^Show workspace group/ });
    await expect(dots.first()).toHaveAttribute("aria-current", "true");
    await expect(tab(page, "Last")).not.toBeInViewport();

    // The dots grow during a press, so slide past the last one, not onto it.
    await dots.nth(1).hover();
    await page.mouse.down();
    await page.getByRole("button", { name: "New workspace" }).hover();
    await page.mouse.up();
    await expect(tab(page, "Last")).toBeInViewport();
    await expect(tab(page, "Personal")).not.toBeInViewport();
    await expect(tab(page, "Personal")).toHaveAttribute("aria-current", "true");
    await expect(page).toHaveURL(pages);

    await dots.first().click();
    await expect(tab(page, "Personal")).toBeInViewport();
  });
});
