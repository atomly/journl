import { journalTitle } from "~/lib/journal-date";
import { browserFixture } from "~/testing/browser/data";
import { savedIds } from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  documentApi,
  expect,
  expectSaved,
  focusNewPageEditor,
  insertTableOnNewPage,
  observePageErrors,
  test,
} from "~/testing/browser/fixtures";
import {
  blockHandle,
  expectOutline,
  lines,
  pageEditor,
  selectLines,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

test("selected lists convert together, typing dismisses handles and plain copy keeps list markers", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Desktop pointer and clipboard acceptance",
  );
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  await focusNewPageEditor(editor);
  await editor.pressSequentially("- One");
  await expectOutline(editor, ["• One"]);
  await editor.press("Enter");
  await expectOutline(editor, ["• One", "• "]);
  await editor.pressSequentially("Two");
  await expectOutline(editor, ["• One", "• Two"]);
  await selectLines(lines(editor).first(), lines(editor).last());
  const blockType = page.getByRole("button", { name: "Block type" });
  const triggerId = await blockType.getAttribute("id");
  // A slow runner can rerender the parent while the opening press is held.
  // The toolbar and its picker must survive those live callback updates.
  await blockType.click({ delay: 700 });
  await expect(blockType).toHaveAttribute("id", triggerId ?? "");
  await expect(blockType).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByRole("menuitemradio", { exact: true, name: "Table" }),
  ).toHaveCount(0);
  await page
    .getByRole("menuitemradio", { exact: true, name: "Numbered list" })
    .click();
  await expectOutline(editor, ["1. One", "2. Two"]);
  await editor.press("ControlOrMeta+c");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /1\. One[\s\S]*2\. Two/,
  );
  await lines(editor).last().hover();
  const handle = blockHandle(page);
  await expect(handle).toBeVisible();
  await editor.press("ArrowRight");
  await editor.pressSequentially("More");
  await expect(handle).toHaveCount(0);
  await lines(editor).first().hover();
  await expect(handle).toBeVisible();
});

test("converting a journal entry keeps its block identity and leaves an expandable page reference", async ({
  page,
}, info) => {
  const errors = await observePageErrors(page);
  // Both projects use the same owner/database. Conversion consumes the entry,
  // so each browser needs its own source date.
  const date = `${1988 + info.repeatEachIndex}-08-${info.project.name === "desktop-chromium" ? "24" : "25"}`;
  await page.goto(`${home}/journal/${date}`);
  const day = page.getByRole("region", { name: journalTitle(date) });
  // Afterwards the same writing is on a page of its own.
  const editor = pageEditor(page).and(
    day.getByRole("textbox").or(page.locator("[data-page-writing-canvas] *")),
  );
  await expect(editor).toHaveAttribute("contenteditable", "true");
  await editor.fill("Entry to move");
  const paragraphs = lines(editor);
  await expect(paragraphs).toHaveCount(1);
  await expect(paragraphs.first()).toHaveText("Entry to move");
  await editor.press("Enter");
  await expect(paragraphs).toHaveCount(2);
  await editor.pressSequentially("Nested writing");
  await expect(paragraphs.last()).toHaveText("Nested writing");
  await editor.press("Tab");
  await expect(paragraphs.first()).toHaveText("Entry to move");
  await expectOutline(editor, ["Entry to move", "  Nested writing"]);
  await expectSaved(page);
  const ids = await savedIds(page, date);
  expect(ids).toHaveLength(2);
  await day
    .getByRole("button", { exact: true, name: "Convert entry to page" })
    .click();
  await page
    .getByRole("textbox", { exact: true, name: "Page title" })
    .fill("Moved journal entry");
  // networkidle can already have fired before the soft navigation. Leaving
  // during the SSE handshake makes WebKit report a canceled page request.
  const pageStream = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === documentApi.changes &&
      new URL(page.url()).pathname.startsWith(
        `/w/${browserFixture.workspaces.paginationOwner}/pages/`,
      )
    );
  });
  await page
    .getByRole("button", { exact: true, name: "Convert to page" })
    .click();
  await expect(page).toHaveURL(/\/pages\//);
  await expect(editor).toContainText("Nested writing");
  await expectOutline(editor, ["Entry to move", "  Nested writing"]);
  expect(await savedIds(page)).toEqual(ids);
  const pagePath = new URL(page.url()).pathname;
  expect((await pageStream).ok()).toBe(true);
  await page.goto(`${home}/journal/${date}`);
  await expect(editor.getByRole("article").getByRole("link")).toHaveJSProperty(
    "href",
    new URL(pagePath, page.url()).href,
  );
  await editor
    .getByRole("button", { exact: true, name: "Reference actions" })
    .click();
  // Links and previews refresh shortly after a save. WebKit reports an error if
  // the reload below cancels that request.
  const refreshed = page.waitForResponse((response) =>
    response.url().includes("references.listBacklinks"),
  );
  await page
    .getByRole("menuitem", { exact: true, name: "Embedded content" })
    .click();
  const embed = editor.getByRole("button", { name: "Moved journal entry" });
  await expect(embed).toHaveAttribute("aria-expanded", "false");
  await embed.click();
  await expect(
    editor.getByRole("document", { name: "Document content" }),
  ).toContainText("Nested writing");
  await expectSaved(page);
  await refreshed;
  await page.reload();
  await expect(embed).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("new tables accept immediate typing and typing hides controls over another cell", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Desktop parked-pointer acceptance",
  );
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  await insertTableOnNewPage(editor);
  const cells = editor.locator("td");
  await expect(cells).toHaveCount(9);
  await cells.first().click();
  await page.keyboard.type("First");
  await expect(cells).toHaveCount(9);
  await cells.last().hover();
  await expect(
    page.getByRole("button", { exact: true, name: "Row actions" }),
  ).toBeVisible();
  await page.keyboard.type(" typed");
  await expect(
    page.getByRole("button", { exact: true, name: "Row actions" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { exact: true, name: "Column actions" }),
  ).toHaveCount(0);
  await expect(cells.first()).toContainText("First typed");
});
