import type { Page, TestInfo } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  expectSaved,
  journalEditor,
  requests,
  test,
} from "~/testing/browser/fixtures";
import {
  lines,
  pageEditor,
  pickEntryAction,
  placeCaretAtEnd,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

/** An entry can become a page once, so every run needs a day of its own. */
function dateFor({ project, repeatEachIndex, retry }: TestInfo, month: string) {
  const day = project.name === "desktop-chromium" ? 1 : 11;
  return `${2060 + repeatEachIndex}-${month}-${String(day + retry).padStart(2, "0")}`;
}

/** Write an entry that is saved, and then ask to make it a page. */
async function writeEntry(page: Page, date: string) {
  await page.goto(`${home}/journal/${date}`);
  const entry = journalEditor(page, date);
  await expect(entry).toBeEditable();
  await entry.fill("Saved before");
  await expectSaved(page);
  await placeCaretAtEnd(lines(entry).first());
  return entry;
}

async function askForPage(page: Page, date: string) {
  await pickEntryAction(page, date, "Convert to page…");
  const dialog = page.getByRole("dialog", {
    exact: true,
    name: "Convert entry to a page",
  });
  await dialog
    .getByRole("textbox", { exact: true, name: "Page title" })
    .fill(`Page of ${date}`);
  return {
    convert: dialog.getByRole("button", {
      exact: true,
      name: "Convert to page",
    }),
    dialog,
  };
}

test("a page made from an entry has the words that were still being saved", async ({
  page,
}, info) => {
  const date = dateFor(info, "05");
  const entry = await writeEntry(page, date);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(requests.saves, async (route) => {
    await held;
    await route.continue();
  });
  await page.keyboard.insertText(", and typed just now");
  await expect(entry).toHaveText("Saved before, and typed just now");
  const { convert, dialog } = await askForPage(page, date);
  await convert.click();
  await expect(
    dialog.getByRole("button", { exact: true, name: "Converting…" }),
  ).toBeDisabled();
  release();
  await expect(page).toHaveURL(/\/pages\//);
  const text = "Saved before, and typed just now";
  await expect(pageEditor(page)).toHaveText(text);
  await page.reload();
  await expect(pageEditor(page)).toHaveText(text);
});

test("an entry with words that can't be saved stays an entry, and the dialog says why", async ({
  page,
}, info) => {
  const date = dateFor(info, "06");
  const entry = await writeEntry(page, date);
  await page.route(requests.saves, (route) => route.abort());
  await page.keyboard.insertText(", and typed offline");
  const text = "Saved before, and typed offline";
  await expect(entry).toHaveText(text);
  const { convert, dialog } = await askForPage(page, date);
  await convert.click();
  await expect(dialog.getByRole("alert")).toContainText(/your (last )?edits/i);
  await expect(page).toHaveURL(new RegExp(`/journal/${date}$`));

  // The same button works once the words can be saved.
  await page.unroute(requests.saves);
  await convert.click();
  await expect(page).toHaveURL(/\/pages\//);
  await expect(pageEditor(page)).toHaveText(text);
});

test("a page made from an entry goes into the chosen folder", async ({
  page,
}, info) => {
  const date = dateFor(info, "07");
  const folder = `Folder of ${date}`;
  const created = await page.request.post("/api/trpc/tree.createFolder", {
    data: { json: { destination: { parent_node_id: null }, name: folder } },
    headers: { "x-workspace-id": browserFixture.workspaces.owner },
  });
  expect(created.ok()).toBe(true);
  await writeEntry(page, date);
  const { convert, dialog } = await askForPage(page, date);
  const destination = dialog.getByRole("combobox", {
    exact: true,
    name: "Destination",
  });
  await expect(destination).toContainText("Personal");
  await destination.click();
  await page.getByRole("option", { exact: true, name: folder }).click();
  await expect(destination).toContainText(folder);
  await convert.click();
  await expect(page).toHaveURL(/\/pages\//);
  const { folder: made } = (await created.json()).result.data.json;
  await page.goto(`${home}/folders/${made.id}`);
  await expect(
    page.getByRole("main").getByRole("link", { name: `Page of ${date}` }),
  ).toBeVisible();
});
