import type { BrowserContext, Page, TestInfo } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  block,
  createNote,
  documentOf,
  renameNote,
  saveBlocks,
} from "~/testing/browser/document-writer";
import {
  expect,
  expectSaved,
  journalEditor,
  requests,
  test,
} from "~/testing/browser/fixtures";
import { pageEditor, pickEntryAction } from "~/testing/browser/writing";

const titleOf = (page: Page) => page.getByPlaceholder("New page");

/** Note each time this tab asks for the title of a document or its workspaces. */
function noteQuestions(page: Page) {
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (!pathname.startsWith("/api/trpc/")) return;
    for (const name of pathname.slice("/api/trpc/".length).split(","))
      if (name === "pages.getTitle" || name === "workspace.list")
        asked.push(name);
  });
  return asked;
}

/** Wait until this tab starts to hear what happens elsewhere. */
const connected = (page: Page) =>
  page.waitForResponse(/\/api\/trpc\/[^?]*events\.follow/);

test("a page does not ask for the names that came with it, and hears a new one", async ({
  page,
}) => {
  const note = await createNote(page, "Lisbon 0");
  const asked = noteQuestions(page);
  const hears = connected(page);
  await page.goto(note.url);
  await expect(pageEditor(page)).toBeEditable();
  await hears;
  expect(asked).toEqual([]);
  let renames = 0;
  await expect(async () => {
    // The connection may still be starting on the server.
    await renameNote(page, note, {
      replaces: `Lisbon ${renames}`,
      title: `Lisbon ${++renames}`,
    });
    await expect(titleOf(page)).toHaveValue(`Lisbon ${renames}`, {
      timeout: 3000,
    });
  }).toPass();
  // Once for each new name at most.
  expect(asked.length).toBeLessThanOrEqual(renames);
});

/** Open a page from the Pages list, so that Back and Forward stay in the app. */
async function openFromList(page: Page, note: { url: string }) {
  await page.goto(note.url.replace(/\/[^/]+$/, ""));
  await page
    .getByRole("table", { name: "Pages" })
    .locator(`a[href="${note.url}"]`)
    .click();
  await expect(pageEditor(page)).toBeEditable();
}

test("coming back to a page asks for nothing, unless it got a name meanwhile", async ({
  page,
}) => {
  const note = await createNote(page, "Porto");
  const asked = noteQuestions(page);
  const hears = connected(page);
  await openFromList(page, note);
  await hears;
  const list = page.getByRole("table", { name: "Pages" });
  await page.goBack();
  await expect(list).toBeVisible();
  await page.goForward();
  await expect(titleOf(page)).toHaveValue("Porto");
  await expect(pageEditor(page)).toBeEditable();
  expect(asked).toEqual([]);

  await page.goBack();
  await expect(list).toBeVisible();
  await renameNote(page, note, { replaces: "Porto", title: "A week in Porto" });
  await page.goForward();
  await expect(titleOf(page)).toHaveValue("A week in Porto");
});

test("a page that was loaded a while ago asks for its name when it opens again", async ({
  page,
}) => {
  await page.clock.install();
  // This tab does not hear of the new name.
  await page.route(requests.hearing, (route) => route.abort());
  const note = await createNote(page, "Faro");
  await openFromList(page, note);
  await page.goBack();
  await expect(page.getByRole("table", { name: "Pages" })).toBeVisible();
  await renameNote(page, note, { replaces: "Faro", title: "A week in Faro" });
  await page.clock.fastForward("00:31");
  await page.goForward();
  await expect(titleOf(page)).toHaveValue("A week in Faro");
});

test("a page whose first connection takes long shows the name that it got meanwhile", async ({
  page,
}) => {
  await page.clock.install();
  let connect!: () => void;
  const connecting = new Promise<void>((resolve) => {
    connect = resolve;
  });
  await page.route(requests.hearing, async (route) => {
    await connecting;
    await route.continue();
  });
  const note = await createNote(page, "Braga");
  await page.goto(note.url);
  await expect(pageEditor(page)).toBeEditable();
  await renameNote(page, note, { replaces: "Braga", title: "A week in Braga" });
  await page.clock.fastForward("00:31");
  await expect(titleOf(page)).toHaveValue("Braga");
  connect();
  await expect(titleOf(page)).toHaveValue("A week in Braga");
});

const journal = `/w/${browserFixture.workspaces.owner}/journal`;

/** Make the entry of a day a page, in a window of its own. */
async function convertElsewhere(context: BrowserContext, date: string) {
  const other = await context.newPage();
  await other.goto(`${journal}/${date}`);
  await expect(journalEditor(other, date)).toHaveText("Written on this day");
  // A day shows its controls once someone turns to it.
  await journalEditor(other, date).focus();
  await pickEntryAction(other, date, "Convert to page…");
  const dialog = other.getByRole("dialog", { name: "Convert entry to a page" });
  await dialog.getByLabel("Page title").fill(`Page of ${date}`);
  await dialog.getByRole("button", { name: "Convert to page" }).click();
  await expect(other).toHaveURL(/\/pages\//);
  await other.close();
}

const cardOf = (page: Page, date: string) =>
  journalEditor(page, date).getByRole("article", { name: `Page of ${date}` });

/** A month that no other test writes in, for each project and try. */
function ownMonth({ project, repeatEachIndex, retry }: TestInfo) {
  const month = (project.name === "desktop-chromium" ? 1 : 7) + retry;
  return `${2093 + repeatEachIndex}-0${month}`;
}

test("the journal asks for no titles, and shows a day that becomes a page in another window", async ({
  context,
  page,
}, info) => {
  const date = `${ownMonth(info)}-20`;
  const asked = noteQuestions(page);
  const hears = connected(page);
  await page.goto(`${journal}/${date}`);
  const entry = journalEditor(page, date);
  await expect(entry).toBeEditable();
  await hears;
  await entry.fill("Written on this day");
  await expectSaved(page);
  expect(asked).toEqual([]);
  await convertElsewhere(context, date);
  await expect(cardOf(page, date)).toBeVisible();
});

test("a day that becomes a page while it is out of sight shows the page once it is reached", async ({
  context,
  page,
}, info) => {
  const month = ownMonth(info);
  const date = `${month}-06`;
  // The list keeps the day next to the visible one, so there are two between.
  const long = [`${month}-04`, `${month}-05`];
  for (const day of [...long, date]) {
    await page.goto(`${journal}/${day}`);
    await expect(journalEditor(page, day)).toBeEditable();
    await journalEditor(page, day).fill("Written on this day");
    await expectSaved(page);
  }
  for (const day of long)
    await saveBlocks(
      page,
      await documentOf(page, day),
      Array.from({ length: 150 }, () =>
        block("paragraph", "A line of a long day. ".repeat(10)),
      ),
    );
  const hears = connected(page);
  await page.reload();
  await hears;
  await expect(journalEditor(page, date)).toBeVisible();
  // The list holds the opened day in its place until someone scrolls.
  await page.evaluate(() => window.dispatchEvent(new Event("wheel")));
  for (const day of [...long].reverse())
    await journalEditor(page, day).locator("p").last().scrollIntoViewIfNeeded();
  await expect(journalEditor(page, date)).toHaveCount(0);

  const heard = page.waitForResponse(/pages\.getTitle/);
  await convertElsewhere(context, date);
  await heard;
  for (const day of long)
    await journalEditor(page, day)
      .locator("p")
      .first()
      .scrollIntoViewIfNeeded();
  await expect(cardOf(page, date)).toBeAttached();
});
