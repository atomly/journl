import {
  createPageFromSidebar,
  expect,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";

test.use({ journalPagination: true });
test("handles follow focus and navigation, hide only for desktop typing, and persist on mobile", async ({
  page,
}, info) => {
  await page.goto("/journal");
  await createPageFromSidebar(page);
  const editor = page.locator(".better-editor-tiptap");
  await typeParagraphs(editor, [
    "Alpha",
    "Middle 1",
    "Middle 2",
    "Middle 3",
    "Beta",
  ]);
  const mobile = info.project.name === "mobile-webkit";
  const rows = editor.locator('[data-better-editor-body="paragraph"]');
  if (mobile) await rows.last().tap();
  else await rows.last().click();
  const handle = page.getByRole("button", {
    exact: true,
    name: "Block actions",
  });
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
  await page.goto("/journal");
  await createPageFromSidebar(page);
  const editor = page.locator(".better-editor-tiptap");
  await typeParagraphs(editor, [
    "First row",
    ...Array.from({ length: 7 }, (_, index) => `Row ${index + 1}`),
  ]);
  const row = editor.locator('[data-better-editor-body="paragraph"]').last();
  if (info.project.name === "mobile-webkit") await row.tap();
  else await row.click();
  const handle = page.getByRole("button", {
    exact: true,
    name: "Block actions",
  });
  await expect(handle).toBeVisible();
  const add = page.getByRole("button", { exact: true, name: "Add block" });
  await expect(add).toHaveCount(0);
  const grip = await handle.boundingBox();
  const content = await row.boundingBox();
  if (!grip || !content) throw new Error("Missing mobile gutter");
  expect(grip.width).toBeGreaterThanOrEqual(44);
  expect(grip.height).toBeGreaterThanOrEqual(44);
  expect(grip.x + grip.width).toBeLessThanOrEqual(content.x);
  await expect(editor).toHaveCSS("padding-left", "54px");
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
  await page.goto("/journal");
  await createPageFromSidebar(page);
  const editor = page.locator(".better-editor-tiptap");
  await typeParagraphs(editor, ["Alpha", "Beta"]);
  await editor.press("Enter");
  await page.keyboard.type("``` ");
  const code = editor.locator('[data-better-editor-body="codeBlock"]');
  await expect(code).toBeVisible();
  // Desktop hides the handle while typing, until the mouse moves.
  if (!isMobile) await code.hover();
  const handle = page.getByRole("button", {
    exact: true,
    name: "Block actions",
  });
  await expect(handle).toBeVisible();
  await expect
    .poll(async () => {
      const grip = await handle.boundingBox();
      const block = await code.boundingBox();
      if (!grip || !block) return false;
      const center = grip.y + grip.height / 2;
      return center > block.y && center < block.y + block.height;
    })
    .toBe(true);
});

test("the handle comes back after the connection does", async ({
  context,
  isMobile,
  page,
}) => {
  await page.goto("/journal");
  await createPageFromSidebar(page);
  const editor = page.locator(".better-editor-tiptap");
  await typeParagraphs(editor, ["Alpha", "Beta"]);
  const beta = editor.locator('[data-better-editor-body="paragraph"]').last();
  if (isMobile) await beta.tap();
  else await beta.click();
  const handle = page.getByRole("button", {
    exact: true,
    name: "Block actions",
  });
  await expect(handle).toBeVisible();
  await context.setOffline(true);
  await expect(editor).toHaveAttribute("contenteditable", "false");
  await expect(handle).toHaveCount(0);
  await context.setOffline(false);
  await expect(editor).toHaveAttribute("contenteditable", "true", {
    timeout: 30_000,
  });
  // A touch screen has no mouse that could bring it back.
  if (!isMobile) await beta.hover();
  await expect(handle).toBeVisible();
});
