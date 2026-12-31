import { browserFixture } from "~/testing/browser/data";
import { savedIds } from "~/testing/browser/document-writer";
import {
  applyEditorLink,
  createPageFromSidebar,
  expect,
  insertTableOnNewPage,
  selectEditorText,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";
import {
  blockAction,
  blockHandle,
  closeBlockActions,
  colorOf,
  copied,
  expectBarOpen,
  expectHandleBeside,
  expectOutline,
  lines,
  pageEditor,
  saveStatus,
  selectLines,
  tableScroller,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });
test.beforeEach(async ({ page }) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  await expect(pageEditor(page)).toBeVisible();
});

test("selected blocks indent together and a child handle remains stable across its gutter", async ({
  isMobile,
  page,
}) => {
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["Parent", "First", "Second"]);
  await selectLines(lines(editor).nth(1), lines(editor).nth(2));
  await expect(
    page.getByRole("toolbar", { name: "Editor controls" }),
  ).toBeVisible();
  await page.keyboard.press("Tab");
  const nested = ["Parent", "  First", "  Second"];
  await expectOutline(editor, nested);
  await page.keyboard.press("Shift+Tab");
  await expectOutline(editor, ["Parent", "First", "Second"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, nested);
  const child = editor.getByText("Second", { exact: true });
  // Undo restores the multi-block selection. Place a caret before testing a
  // single-block handle; clicking a selected group intentionally retains it.
  await child.click();
  await child.hover();
  const rect = await child.boundingBox();
  if (!rect) throw new Error("Child row missing");
  await page.mouse.move(rect.x - 16, rect.y + 12);
  const handle = blockHandle(page);
  await expectHandleBeside(child);
  expect((await handle.boundingBox())?.width).toBe(isMobile ? 10 : 12);
  await handle.click();
  if (isMobile) await expectBarOpen(page);
  await expect(blockAction(page, "Undo")).toBeVisible();
  // The bar of a phone has words under its icons, and no tooltips.
  if (!isMobile) {
    await blockAction(page, "Duplicate block").hover();
    // The hint of the handle can still be fading out beside this one.
    await expect(
      page.getByRole("tooltip").filter({ hasText: "Duplicate" }),
    ).toBeVisible();
    // The first Escape can close the tooltip only.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    if (await page.getByRole("menu").count())
      await page.keyboard.press("Escape");
  }
  await closeBlockActions(page);
  // The handle selected its block, so a copy has that block only.
  expect(await copied(editor)).toBe("Second");
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, nested);
});

test("select-all text keeps formatting controls available and saves their changes", async ({
  page,
}) => {
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["First paragraph", "Second paragraph"]);
  const plain = await colorOf(lines(editor).first());
  await selectEditorText(editor);
  const colors = page.getByRole("button", { exact: true, name: "Colors" });
  await expect(colors).toBeEnabled();
  // The innermost element around the words has their color.
  const expectColored = async () => {
    for (const text of ["First paragraph", "Second paragraph"])
      await expect
        .poll(() => colorOf(editor.getByText(text, { exact: true })))
        .not.toBe(plain);
  };
  await colors.click();
  await page.getByRole("button", { exact: true, name: "Text purple" }).click();
  await expectColored();
  await selectEditorText(editor);
  await page.getByRole("button", { exact: true, name: "Bold" }).click();
  await expect(editor.locator("strong")).toHaveText([
    "First paragraph",
    "Second paragraph",
  ]);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(editor.locator("strong")).toHaveText([
    "First paragraph",
    "Second paragraph",
  ]);
  await expectColored();
});

test("tables are discoverable and row/column edits save on the actual route", async ({
  isMobile,
  page,
}) => {
  const editor = pageEditor(page);
  await insertTableOnNewPage(editor);
  const table = editor.locator("table");
  await expect(table.locator("tr")).toHaveCount(3);
  await expect(table.locator("tr").first().locator("td")).toHaveCount(3);
  const change = async (axis: string, name: string) => {
    await table.locator("td").first().hover();
    await expectHandleBeside(table);
    await blockHandle(page).click();
    // The bar of a phone has one list with everything for the table.
    if (isMobile) {
      await expectBarOpen(page);
      await blockAction(page, "Table").click();
    } else await blockAction(page, axis).hover();
    await blockAction(page, name).click();
    await closeBlockActions(page);
  };
  await change("Rows", "Insert row below");
  await expect(table.locator("tr")).toHaveCount(4);
  await change("Columns", "Insert column right");
  await expect(table.locator("tr").first().locator("td")).toHaveCount(4);
  const wrapper = await tableScroller(table);
  await wrapper.evaluate(async (element) => {
    // A new column scrolls into view, until the reader scrolls.
    element.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    element.scrollLeft = element.scrollWidth;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  const last = table.locator("td").last();
  await last.hover({ position: { x: 2, y: 2 } });
  await last.hover();
  const rowHandle = page.getByRole("button", {
    exact: true,
    name: "Row actions",
  });
  const columnRail = page.getByRole("button", {
    exact: true,
    name: "Add column",
  });
  await expect(rowHandle).toBeVisible();
  await expect(columnRail).toBeVisible();
  await expect
    .poll(async () => {
      const row = await rowHandle.boundingBox();
      const rail = await columnRail.boundingBox();
      return row && rail
        ? row.x - rail.x - rail.width
        : Number.NEGATIVE_INFINITY;
    })
    .toBeGreaterThanOrEqual(1);
  await rowHandle.click();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Insert row below" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(table.locator("tr")).toHaveCount(4);
  await expect(table.locator("tr").first().locator("td")).toHaveCount(4);
});

test("a plain link exposes consistent display choices and converts to a card", async ({
  page,
}) => {
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["Example link"]);
  await selectEditorText(editor);
  await applyEditorLink(page, "https://example.com");
  await expect(
    editor.getByRole("link", { name: "Example link" }),
  ).toBeVisible();
  await page.getByRole("button", { exact: true, name: "Display as" }).click();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Mention" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Embedded content" }),
  ).toBeHidden();
  await page.getByRole("menuitem", { exact: true, name: "Card" }).click();
  await expect(
    editor.getByRole("article", { name: /reference card$/ }),
  ).toBeVisible();
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(
    editor.getByRole("article", { name: /reference card$/ }),
  ).toBeVisible();
});

test("native handle drag moves nested blocks and copies receive fresh identities", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Native mouse drag is a desktop interaction",
  );
  const editor = pageEditor(page);
  await editor.fill("Parent move");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("Child move");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.insertText("Last root");
  await expectOutline(editor, ["Parent move", "  Child move", "Last root"]);
  await expect.poll(async () => (await savedIds(page)).length).toBe(3);
  const [parentId, childId, lastId] = await savedIds(page);
  const copyModifier = (await page.evaluate(() =>
    /Mac/.test(navigator.platform),
  ))
    ? "Alt"
    : "Control";
  const drag = async (copy: boolean) => {
    const source = editor.getByText("Parent move", { exact: true });
    const target = editor.getByText("Last root", { exact: true });
    await source.hover();
    const handle = blockHandle(page);
    // A hover changes the live handle's anchor. Wait for the source handle
    // before starting the native drag, rather than grabbing the previous row.
    await expect
      .poll(async () => {
        const origin = await source.boundingBox();
        const grip = await handle.boundingBox();
        if (!origin || !grip) return false;
        const center = grip.y + grip.height / 2;
        return center >= origin.y && center <= origin.y + origin.height;
      })
      .toBe(true);

    const destination = await target.boundingBox();
    if (!destination) throw new Error("Missing drop target");
    if (copy) await page.keyboard.down(copyModifier);
    try {
      await handle.dragTo(target, {
        targetPosition: {
          x: Math.min(100, destination.width / 2),
          y: destination.height * 0.75,
        },
      });
    } finally {
      if (copy) await page.keyboard.up(copyModifier);
    }
  };
  await drag(false);
  await expectOutline(editor, ["Last root", "Parent move", "  Child move"]);
  await expect.poll(() => savedIds(page)).toEqual([lastId, parentId, childId]);
  await drag(true);
  const withCopy = [
    "Last root",
    "Parent move",
    "  Child move",
    "Parent move",
    "  Child move",
  ];
  await expectOutline(editor, withCopy);
  await expect.poll(async () => (await savedIds(page)).length).toBe(5);
  const ids = await savedIds(page);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toContain(parentId);
  expect(ids).toContain(childId);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, withCopy);
});
