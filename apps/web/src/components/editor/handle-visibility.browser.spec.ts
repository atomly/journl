import { assistantWrites, modelAnswers } from "~/testing/browser/assistant";
import { browserFixture } from "~/testing/browser/data";
import { block, openNote } from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";
import {
  blockHandle,
  lines,
  pageEditor,
  placeCaret,
  selectLines,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });
test("handles follow focus and navigation, hide only for desktop typing, and persist on mobile", async ({
  page,
}, info) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  await typeParagraphs(editor, [
    "Alpha",
    "Middle 1",
    "Middle 2",
    "Middle 3",
    "Beta",
  ]);
  const mobile = info.project.name === "mobile-webkit";
  const rows = lines(editor);
  if (mobile) await rows.last().tap();
  else await rows.last().click();
  const handle = blockHandle(page);
  await expect(handle).toBeVisible();
  const follows = async (index: number) => {
    await expect
      .poll(async () => {
        const grip = await handle.boundingBox();
        const row = await rows.nth(index).boundingBox();
        return grip && row
          ? Math.abs(grip.y - row.y)
          : Number.POSITIVE_INFINITY;
      })
      .toBeLessThan(35);
  };
  await follows(4);
  await page.keyboard.insertText("!");
  if (mobile) await expect(handle).toBeVisible();
  else await expect(handle).toHaveCount(0);
  // Keyboard navigation changes the target even when the mouse hasn't moved.
  await page.keyboard.press("ArrowLeft");
  await expect(handle).toBeVisible();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowUp");
  await follows(0);
  await page.keyboard.insertText("!");
  if (mobile) {
    await expect(handle).toBeVisible();
    await page.getByPlaceholder("New page").focus();
    await expect(handle).toBeVisible();
    await expect(
      page.getByRole("button", { exact: true, name: "Add block" }),
    ).toHaveCount(0);
  } else {
    await expect(handle).toHaveCount(0);
    await rows.last().hover();
    await expect(
      page.getByRole("button", { exact: true, name: "Add block" }),
    ).toBeVisible();
    await follows(4);
    await page.getByPlaceholder("New page").focus();
    await expect(handle).toHaveCount(0);
    await editor.focus();
    await expect(handle).toBeVisible();
    await follows(0);
  }
});

test("mobile handles stay aligned with their block as the viewport shrinks and restores", async ({
  page,
}, info) => {
  await page.setViewportSize({ height: 844, width: 390 });
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  await typeParagraphs(editor, [
    "First row",
    ...Array.from({ length: 7 }, (_, index) => `Row ${index + 1}`),
  ]);
  const row = lines(editor).last();
  if (info.project.name === "mobile-webkit") await row.tap();
  else await row.click();
  const handle = blockHandle(page);
  await expect(handle).toBeVisible();
  const add = page.getByRole("button", { exact: true, name: "Add block" });
  await expect(add).toHaveCount(0);
  const grip = await handle.boundingBox();
  const content = await row.boundingBox();
  if (!grip || !content) throw new Error("Missing mobile gutter");
  expect(grip.width).toBeGreaterThanOrEqual(24);
  expect(grip.height).toBeGreaterThanOrEqual(44);
  // Only the dots are drawn. The room around them takes the finger.
  const dots = await handle.locator("svg").boundingBox();
  if (!dots) throw new Error("Missing the dots of the handle");
  expect(dots.x + dots.width).toBeLessThanOrEqual(content.x);
  await expect(editor).toHaveCSS("padding-left", "20px");
  await expect(editor).toHaveCSS("padding-right", "16px");
  const relativeTop = async () => {
    const grip = await handle.boundingBox();
    const block = await row.boundingBox();
    if (!grip || !block) throw new Error("Missing block handle geometry");
    return grip.y - block.y;
  };
  await expect.poll(relativeTop).toBeGreaterThan(-20);
  const initial = await relativeTop();
  const bounds = await row.boundingBox();
  if (!bounds) throw new Error("Missing selected block");
  // Leave the first line visible but insufficient room for the whole rail.
  // This exercises keyboard-like clipping without claiming a physical keyboard.
  const reducedHeight = Math.ceil(bounds.y + 45);
  expect(reducedHeight).toBeLessThan(844);
  await page.setViewportSize({ height: reducedHeight, width: 390 });
  await expect(handle).toBeVisible();
  await expect
    .poll(async () => Math.abs((await relativeTop()) - initial))
    .toBeLessThan(2);
  await page.keyboard.insertText("!");
  await expect(handle).toBeVisible();
  await expect
    .poll(async () => Math.abs((await relativeTop()) - initial))
    .toBeLessThan(2);
  await page.setViewportSize({ height: 844, width: 390 });
  await expect
    .poll(async () => Math.abs((await relativeTop()) - initial))
    .toBeLessThan(2);
});

test("the handle is beside a new code block", async ({ page, isMobile }) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["Alpha", "Beta"]);
  await editor.press("Enter");
  await page.keyboard.type("``` ");
  const code = editor.locator("pre");
  await expect(code).toBeVisible();
  // Desktop hides the handle while typing, until the mouse moves.
  if (!isMobile) await code.hover();
  const handle = blockHandle(page);
  await expect(handle).toBeVisible();
  await expect
    .poll(async () => {
      const grip = await handle.boundingBox();
      const header = await editor
        .getByRole("combobox", { name: "Code language" })
        .boundingBox();
      const block = await code.boundingBox();
      if (!grip || !header || !block) return false;
      const center = grip.y + grip.height / 2;
      return center > header.y && center < block.y + block.height;
    })
    .toBe(true);
});

test("handles still come and go after the window was resized while the assistant wrote", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Handles stay on a phone, also during typing");
  await assistantWrites(page);
  const model = await modelAnswers(page);
  const editor = await openNote(page, [
    block("paragraph", "Alpha"),
    block("paragraph", "Beta"),
  ]);
  const alpha = lines(editor).first();
  const composer = page
    .getByPlaceholder("Ask anything...")
    .filter({ visible: true });
  if (!(await composer.isVisible()))
    await page
      .getByRole("button", { exact: true, name: "Toggle Chat Sidebar" })
      .click();
  await selectLines(alpha);
  await composer.fill("Improve this");
  await composer.press("Enter");
  await model.next();
  await expect(editor).toHaveAttribute("aria-readonly", "true");

  // Narrow enough for the layout of a phone, and back.
  const size = page.viewportSize();
  if (!size) throw new Error("The window has no size");
  await page.setViewportSize({ ...size, width: 600 });
  await expect(page.locator("header")).toBeVisible();
  await page.setViewportSize(size);
  await page
    .getByRole("button", { exact: true, name: "Stop AI writing" })
    .click();
  await expect(editor).toBeEditable();

  await alpha.hover();
  await expect(blockHandle(page)).toBeVisible();
  await placeCaret(alpha);
  await page.keyboard.type("!");
  await expect(alpha).toHaveText("Alpha!");
  await expect(blockHandle(page)).toHaveCount(0);
});
