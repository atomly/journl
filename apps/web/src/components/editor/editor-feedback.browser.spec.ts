import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  expectSaved,
  focusNewPageEditor,
  insertTableOnNewPage,
  observePageErrors,
  test,
} from "~/testing/browser/fixtures";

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
  const editor = page.locator(".better-editor-tiptap");
  await focusNewPageEditor(editor);
  const rows = editor.locator('[data-better-editor-body="bulletListItem"]');
  await editor.pressSequentially("- One");
  await expect(rows).toHaveText(["One"]);
  await editor.press("Enter");
  await expect(rows).toHaveText(["One", ""]);
  await editor.pressSequentially("Two");
  await expect(rows).toHaveText(["One", "Two"]);
  await editor.evaluate(async (root) => {
    const rows = root.querySelectorAll(
      '[data-better-editor-body="bulletListItem"]',
    );
    const first = rows[0]?.firstChild;
    const last = rows[1]?.firstChild;
    if (!first || !last) throw new Error("Missing selected list fixture");
    getSelection()?.setBaseAndExtent(
      first,
      0,
      last,
      last.textContent?.length ?? 0,
    );
    document.dispatchEvent(new Event("selectionchange"));
    await new Promise(requestAnimationFrame);
  });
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
  await expect(
    editor.locator('[data-better-editor-body="numberedListItem"]'),
  ).toHaveCount(2);
  await editor.press("ControlOrMeta+c");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /1\. One[\s\S]*2\. Two/,
  );
  await editor.locator("[data-better-editor-body]").last().hover();
  const handle = page.getByRole("button", {
    exact: true,
    name: "Block actions",
  });
  await expect(handle).toBeVisible();
  await editor.press("ArrowRight");
  await editor.pressSequentially("More");
  await expect(handle).toHaveCount(0);
  await editor.locator("[data-better-editor-body]").first().hover();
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
  const day = page.locator(`[data-journal-day="${date}"]`);
  const editor = page
    .locator("[data-page-writing-canvas]")
    .or(day)
    .locator(".better-editor-tiptap")
    .first();
  await expect(editor).toHaveAttribute("contenteditable", "true");
  await editor.fill("Entry to move");
  const paragraphs = editor.locator('[data-better-editor-body="paragraph"]');
  await expect(paragraphs).toHaveCount(1);
  await expect(paragraphs.first()).toHaveText("Entry to move");
  await editor.press("Enter");
  await expect(paragraphs).toHaveCount(2);
  await editor.pressSequentially("Nested writing");
  await expect(paragraphs.last()).toHaveText("Nested writing");
  await editor.press("Tab");
  await expect(paragraphs.first()).toHaveText("Entry to move");
  await expect(
    editor.locator(
      '[data-better-editor-children] [data-better-editor-body="paragraph"]',
    ),
  ).toHaveText("Nested writing");
  await expectSaved(page);
  const ids = await editor
    .locator("[data-block-id]")
    .evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLElement).dataset.blockId),
    );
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
      url.pathname === "/api/collaboration/events" &&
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
  expect(
    await editor
      .locator("[data-block-id]")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.blockId),
      ),
  ).toEqual(ids);
  const pagePath = new URL(page.url()).pathname;
  expect((await pageStream).ok()).toBe(true);
  await page.goto(`${home}/journal/${date}`);
  await expect(
    editor.locator(".content-reference-card-heading a"),
  ).toHaveJSProperty("href", new URL(pagePath, page.url()).href);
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
  await editor.locator(".content-embed-toggle").click();
  await expect(editor.locator(".content-embed-content")).toContainText(
    "Nested writing",
  );
  await expectSaved(page);
  await refreshed;
  await page.reload();
  await expect(editor.locator(".content-embed")).toHaveCount(1);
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
  const editor = page.locator(".better-editor-tiptap");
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
