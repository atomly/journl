import { writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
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
  openNavigation,
  removeAddedWorkspaces,
} from "~/testing/browser/workspaces";
import { pickEntryAction, saveStatus } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

/** Phones keep the sidebar in a sheet. */
const tabs = (page: Page) => page.getByRole("group", { name: "Workspaces" });
const tab = (page: Page, name: string) =>
  tabs(page).getByRole("link", { exact: true, name });
const tabNames = (page: Page) =>
  tabs(page)
    .getByRole("link")
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute("aria-label")),
    );

test.afterEach(async ({ page }) => {
  await removeAddedWorkspaces(page);
});

test("each workspace has its own journal, and switching leaves other tabs alone", async ({
  page,
  context,
  isMobile,
}) => {
  const date = `2098-12-${isMobile ? "17" : "16"}`;
  const day = `/journal/${date}`;
  const personal = `/w/${browserFixture.workspaces.owner}${day}`;
  await page.goto(personal);
  const other = await context.newPage();
  await other.goto(personal);

  await openNavigation(page, isMobile);
  // With one workspace the menu still offers more than editing it.
  await page.getByRole("button", { name: "Personal workspace" }).click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "Edit workspace",
    "New workspace",
  ]);
  await page.getByRole("menuitem", { name: "New workspace" }).click();
  const create = page.getByRole("dialog", { name: "New workspace" });
  await create.getByRole("textbox", { name: "Name" }).fill("Garden");
  await create.getByRole("button", { name: "Change icon" }).click();
  await page.getByRole("gridcell", { exact: true, name: "Sprout" }).click();
  await create.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/w\/[\da-f-]{36}\/journal$/);
  await expect(page.locator("header[data-hidden]")).toContainText("Garden");
  await expect(other).toHaveURL(personal);

  const garden = page.url().replace("/journal", day);
  await page.goto(garden);
  const work = journalEditor(page, date);
  const original = journalEditor(other, date);
  await Promise.all([
    expect(work).toBeEditable(),
    expect(original).toBeEditable(),
  ]);
  await Promise.all([work.press("G"), original.press("P")]);
  for (const open of [other, page])
    await expect(saveStatus(open)).toContainText("Saved");
  await Promise.all([page.reload(), other.reload()]);
  await expect(work).toHaveText("G");
  await expect(original).toHaveText("P");

  await openNavigation(page, isMobile);
  await tab(page, "Personal").click();
  await expect(page).toHaveURL(personal);
  // On phones the sheet stays, to look around or switch again. It hides the
  // journal behind it from assistive technology, and from roles.
  const text = page.locator(`[data-journal-day="${date}"] [role=textbox]`);
  await expect(text).toHaveText("P");
  if (isMobile) await expect(tab(page, "Personal")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(garden);
  await expect(text).toHaveText("G");
  await other.close();
});

test("a switch opens the workspace before the server answers", async ({
  page,
  isMobile,
}) => {
  const { id } = await addWorkspace(page, "Garden", "Sprout");
  await addPages(page, id, ["Seed list"]);

  const preloaded = Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("tree.getChildrenPaginated") &&
        response.request().headers()["x-workspace-id"] === id,
    ),
    page.waitForResponse(
      (response) =>
        response.url().includes(`/w/${id}/journal`) &&
        "next-router-prefetch" in response.request().headers(),
    ),
  ]);
  await page.goto(`/w/${browserFixture.workspaces.owner}/journal`);
  await openNavigation(page, isMobile);
  await preloaded;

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
  await tab(page, "Garden").click();
  await expect(page).toHaveURL(`/w/${id}/journal`);
  await expect(page.getByRole("heading", { name: "Garden" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Seed list" })).toBeVisible();
  // Not by role: on a phone the navigation is still open over the note.
  const writing = page.locator("[contenteditable]");
  await expect(writing).toHaveCount(0);

  answer();
  await expect(writing.first()).toBeVisible();
  await expect(writing.first()).toBeEditable();
});

test("a new account opens its journal in a workspace of its own", async ({
  browser,
  sessions,
}) => {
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

test("reorder, rename and permanently delete a workspace", async ({
  page,
  isMobile,
}, info) => {
  await addWorkspace(page, "Research notes for a very long project");
  await addWorkspace(page, "Travel", "Mountain");
  await page.goto(`${home}/pages`);
  await openNavigation(page, isMobile);
  const heading = (name: string) =>
    page.getByRole("button", { exact: true, name: `${name} workspace` });

  // A reload would cancel a save that is still on its way.
  const saved = page.waitForResponse(/workspace\.reorder/);
  await tab(page, "Travel").press("Alt+ArrowLeft");
  await expect(tab(page, "Travel")).toBeFocused();
  const order = [
    "Personal",
    "Travel",
    "Research notes for a very long project",
  ];
  await expect.poll(() => tabNames(page)).toEqual(order);
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await openNavigation(page, isMobile);
  await expect.poll(() => tabNames(page)).toEqual(order);

  // The menu on the name switches too, and shows which one is open.
  await heading("Personal").click();
  await expect(
    page.getByRole("menuitemradio", { exact: true, name: "Personal" }),
  ).toBeChecked();
  await page
    .getByRole("menuitemradio", {
      name: "Research notes for a very long project",
    })
    .click();
  await heading("Research notes for a very long project").click();
  await page.getByRole("menuitem", { name: "Edit workspace" }).click();
  const edit = page.getByRole("dialog", { name: "Edit workspace" });
  await edit.getByRole("textbox", { name: "Name" }).fill("Reading");
  const change = edit.getByRole("button", { name: "Change icon" });
  const picker = page.getByRole("dialog", { name: "Choose an icon" });
  await change.click();
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("icon-picker.png"),
  });
  // Escape closes the picker and leaves the dialog.
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await change.click();
  await picker.getByRole("tab", { name: "Emoji" }).click();
  await picker.getByRole("combobox", { name: "Search emoji" }).fill("library");
  await picker.getByRole("gridcell", { exact: true, name: "books" }).click();
  await expect(picker).toBeHidden();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(heading("Reading")).toContainText("📚");

  await heading("Reading").click();
  await page.getByRole("menuitem", { name: "Delete workspace…" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete Reading?" });
  await expect(confirm).toContainText(
    "permanently deletes 0 pages, 0 folders and 0 journal entries",
  );
  const remove = confirm.getByRole("button", { name: "Delete workspace" });
  await confirm.getByRole("textbox").fill("Read");
  await expect(remove).toBeDisabled();
  await confirm.getByRole("textbox").fill("Reading");
  await remove.click();
  await expect(page).toHaveURL(/\/w\/[^/]+\/pages$/);
  await expect.poll(() => tabNames(page)).toEqual(["Personal", "Travel"]);
});

test("keyboard shortcuts and the header switch workspaces while the sidebar is closed", async ({
  page,
  isMobile,
}) => {
  const work = await addWorkspace(page, "Work", "BriefcaseBusiness");
  await page.goto(`${home}/journal`);
  const header = page.locator("header[data-hidden]");
  if (isMobile) {
    await header
      .getByRole("button", { name: "Switch workspace, current workspace" })
      .click();
    await page
      .getByRole("dialog", { name: "Workspaces" })
      .getByRole("button", { exact: true, name: "Work" })
      .click();
  } else {
    await expect(header).toContainText("Personal");
    await page.keyboard.press("Alt+2");
  }
  await expect(page).toHaveURL(`/w/${work.id}/journal`);
  await expect(header).toContainText("Work");
  if (isMobile) return;
  await page.getByRole("button", { name: "Toggle Sidebar" }).first().click();
  await header.getByRole("button", { name: /current workspace Work/ }).click();
  await page
    .getByRole("dialog", { name: "Workspaces" })
    .getByRole("button", { exact: true, name: "Personal" })
    .click();
  await expect(page).toHaveURL(`/w/${browserFixture.workspaces.owner}/journal`);
});

test("a tablet opens with the sidebar closed and the workspace in the header", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Phones never draw the open sidebar");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ height: 1000, width: 834 });
  await page.goto(`${home}/pages`);
  await expect(
    page.getByRole("button", { name: /current workspace Personal/ }),
  ).toBeVisible();
  // The server drew the sidebar open. React must still accept its markup.
  expect(errors).toEqual([]);
});

test("a journal entry moves to the same day elsewhere, but never over another entry", async ({
  page,
  isMobile,
}) => {
  const work = await addWorkspace(page, "Work", "BriefcaseBusiness");
  const date = `2098-11-${isMobile ? "17" : "16"}`;
  const day = `/journal/${date}`;
  const text = isMobile ? "Zebra from a phone" : "Zebra from a desk";
  await page.goto(`/w/${browserFixture.workspaces.owner}${day}`);
  const editor = journalEditor(page, date);
  await expect(editor).toBeEditable();
  await editor.fill(text);
  const move = () => pickEntryAction(page, date, "Move to workspace…");
  const places = page.getByRole("listbox", { name: "Places" });
  const toast = page.locator('[data-slot="toast"]');
  const moveToWork = async () => {
    // A day shows its controls once someone turns to it.
    await editor.focus();
    await move();
    await expect(
      places.getByRole("option", { name: "Personal Here now" }),
    ).toBeDisabled();
    await places.getByRole("option", { exact: true, name: "Work" }).click();
    await expect(toast).toContainText("Moved to Work");
    await expect(page).toHaveURL(`/w/${work.id}${day}`);
    await expect(editor).toHaveText(text);
  };
  await moveToWork();
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(page).toHaveURL(`/w/${browserFixture.workspaces.owner}${day}`);
  await expect(editor).toHaveText(text);
  // A preview shows first, which can't be edited.
  await expect(editor).toHaveAttribute("contenteditable", "true");
  await moveToWork();

  await page.goto(`/w/${browserFixture.workspaces.owner}${day}`);
  await expect(editor).toBeEditable();
  await expect(editor).toHaveText("");
  await editor.fill("Another day");
  await move();
  await expect(
    places.getByRole("option", { name: "Work Already has an entry" }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(places).toHaveCount(0);

  // Search stays in this workspace until it is asked to look everywhere.
  await page.getByRole("button", { name: "Search notes" }).click();
  const search = page.getByRole("dialog", { name: "Search your notebook" });
  const searched = page.waitForResponse(/notes\.getSimilarNotes/);
  await search.getByRole("combobox", { name: "Search notes" }).fill("zebra");
  const result = search.getByRole("option", { name: new RegExp(text) });
  await searched;
  await expect(result).toHaveCount(0);
  await search.getByRole("combobox", { name: "Search in" }).click();
  await page.getByRole("option", { name: "All workspaces" }).click();
  await expect(result).toContainText("Work");
  await result.click();
  await expect(page).toHaveURL(`/w/${work.id}${day}`);
});

test("a moved page keeps its place on screen, and the list offers to open it", async ({
  page,
  isMobile,
}) => {
  const work = await addWorkspace(page, "Work", "BriefcaseBusiness");
  const title = isMobile ? "Phone plans" : "Desk plans";
  const created = await page.request.post("/api/trpc/tree.createPage", {
    data: { json: { destination: { parent_node_id: null }, title } },
    headers: { "x-workspace-id": browserFixture.workspaces.owner },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const { page: note } = (await created.json()).result.data.json;
  const move = async (to: string) => {
    await openNavigation(page, isMobile);
    const actions = page.getByRole("button", {
      exact: true,
      name: `Actions for ${title}`,
    });
    await scrollPagesTo(page.getByRole("link", { exact: true, name: title }));
    await actions.focus();
    await actions.press("Enter");
    await page.evaluate(() => {
      const w = window as any; w.rec = []; const t0 = performance.now(); if (w.on) return; w.on = true;
      const n = (e: any) => e?.getAttribute ? `${e.tagName}.${e.getAttribute("role") ?? ""}.${(e.getAttribute("aria-label") ?? e.id ?? "").slice(0, 25)}.${(e.textContent ?? "").slice(0, 12)}` : e === document ? "document" : String(e);
      for (const type of ["pointerdown", "mousedown", "touchstart", "touchend", "pointerup", "mouseup", "click", "pointercancel", "gotpointercapture", "lostpointercapture", "focusin", "scroll", "pointerover"])
        for (const c of [true, false]) window.addEventListener(type, (e: any) => w.rec.push(`${Math.round(performance.now() - t0)} ${type}${c ? "(1)" : ""} ${n(e.target)} at ${e.clientX},${e.clientY} by=${e.pointerType ?? ""} prev=${e.defaultPrevented} under=${e.clientX ? n(document.elementFromPoint(e.clientX, e.clientY)) : ""}`), c);
      let was = "";
      setInterval(() => { const i = [...document.querySelectorAll("[role=menuitem]")].find((x) => x.textContent?.includes("Move to")); const r = i?.getBoundingClientRect(); const now = `item ${r ? `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}` : "-"} same=${i === w.item} menu=${[...(i?.closest("[role=menu]")?.attributes ?? [])].map((a) => a.name).filter((a) => /open|closed|starting|ending|instant/.test(a))} places=${document.querySelectorAll("[role=listbox]").length} dialogs=${document.querySelectorAll("[role=dialog]").length}`; w.item = i; if (now !== was) w.rec.push(`${Math.round(performance.now() - t0)} ${now}`); was = now; }, 4);
    });
    await page.getByRole("menuitem", { name: "Move to…" }).click();
    const opened = await page.getByRole("listbox", { name: "Places" }).waitFor({ timeout: 6000 }).then(() => true, () => false);
    writeFileSync(test.info().outputPath(`rec-${to}.txt`), `MOVE ${to} opened=${opened}\n${await page.evaluate(() => (window as any).rec.join("\n"))}\nEND`);
    if (!opened) { throw new Error("no places"); }
    await page
      .getByRole("listbox", { name: "Places" })
      .getByRole("option", { exact: true, name: to })
      .click();
  };
  const toast = page.locator('[data-slot="toast"]');

  await page.goto(`/w/${browserFixture.workspaces.owner}/journal`);
  await move("Work");
  await expect(toast).toContainText("Moved to Work");
  await expect(page).toHaveURL(`/w/${browserFixture.workspaces.owner}/journal`);
  await toast.getByRole("button", { name: "Open" }).click();
  await expect(page).toHaveURL(`/w/${work.id}/pages/${note.id}`);
  await expect(page.getByPlaceholder("New page")).toHaveValue(title);

  await page.goto(`/w/${work.id}/pages/${note.id}`);
  await expect(page.getByPlaceholder("New page")).toHaveValue(title);
  await move("Personal");
  await expect(page).toHaveURL(
    `/w/${browserFixture.workspaces.owner}/pages/${note.id}`,
  );
  // A link from before the move still finds it.
  await page.goto(`/w/${work.id}/pages/${note.id}`);
  await expect(page).toHaveURL(
    `/w/${browserFixture.workspaces.owner}/pages/${note.id}`,
  );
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
  test("dots look through the groups without switching workspace", async ({
    page,
    isMobile,
  }, info) => {
    for (const [name, icon] of [
      ["Reading", "BookOpen"],
      ["Work", "BriefcaseBusiness"],
      ["Garden", "Sprout"],
      ["Travel", "Mountain"],
      ["Music", "Music"],
      ["Photography", "Camera"],
      ["Family", "Heart"],
      ["Ideas", "Sparkles"],
      ["Cafés", "Coffee"],
      ["Languages", "Globe"],
      ["Favorites", "Star"],
      ["Art", "🎨"],
    ])
      await addWorkspace(page, name ?? "", icon);
    const path = `/w/${browserFixture.workspaces.workspaceOwner}/pages`;
    await page.goto(path);
    await openNavigation(page, isMobile);
    const dots = tabs(page).getByRole("button", {
      name: /^Show workspace group/,
    });
    const selected = tab(page, "Personal");
    await expect(dots).toHaveCount(4);
    await expect(dots.first()).toHaveAttribute("aria-current", "true");
    await expect(selected).toBeInViewport();
    await expect(tab(page, "Garden")).toBeInViewport();
    await expect(tab(page, "Travel")).not.toBeInViewport();
    await page.screenshot({
      animations: "disabled",
      path: info.outputPath("workspace-sidebar.png"),
    });

    await dots.nth(1).click();
    await expect(dots.nth(1)).toHaveAttribute("aria-current", "true");
    await expect(selected).not.toBeInViewport();
    await dots.nth(1).hover();
    await page.mouse.down();
    const last = await dots.last().boundingBox();
    if (!last) throw new Error("Missing final group");
    // The dots are still growing, so slide past the end instead of onto one.
    await page.mouse.move(last.x + 200, last.y + last.height / 2);
    await expect(dots.last()).toHaveAttribute("aria-current", "true");
    await page.mouse.up();
    await expect(tab(page, "Art")).toBeInViewport();
    await expect(selected).toHaveAttribute("aria-current", "true");
    await expect(page).toHaveURL(path);
    await dots.first().click();
    await expect(selected).toBeInViewport();
  });
});
