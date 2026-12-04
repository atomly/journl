import { expect, test } from "~/testing/browser/fixtures";

test.use({ journalPagination: true });
test("page keyboard order follows search, title and document without changing toolbar access", async ({
  page,
}) => {
  await page.goto("/journal");
  const create = page.getByRole("button", { exact: true, name: "New page" });
  if (!(await create.isVisible()))
    await page
      .getByRole("button", { exact: true, name: "Toggle Sidebar" })
      .click();
  const previous = page.url();
  await create.click();
  await expect(page).not.toHaveURL(previous);
  await page.keyboard.press("Escape");
  const title = page.getByPlaceholder("New page");
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  const search = page.getByRole("button", {
    exact: true,
    name: "Search notes",
  });
  await expect(editor).toBeVisible();
  await search.focus();
  await page.keyboard.press("Tab");
  await expect(title).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(search).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(title).toBeFocused();
  await title.fill("Keyboard order");
  await title.press("Shift+Enter");
  await page.keyboard.insertText("Second title line");
  await expect(title).toHaveValue("Keyboard order\nSecond title line");
  await page.keyboard.press("Tab");
  await expect(editor).toBeFocused();
  const paragraphs = editor.locator('[data-better-editor-body="paragraph"]');
  await page.keyboard.insertText("Body from the title");
  await expect(paragraphs).toHaveText(["Body from the title"]);
  await title.press("Enter");
  await expect(editor).toBeFocused();
  await expect
    .poll(() =>
      paragraphs.first().evaluate((paragraph) => {
        const selection = paragraph.ownerDocument.getSelection();
        return (
          selection?.isCollapsed === true &&
          selection.anchorOffset === 0 &&
          paragraph.contains(selection.anchorNode)
        );
      }),
    )
    .toBe(true);
  await page.keyboard.insertText("Start: ");
  await expect(paragraphs).toHaveText(["Start: Body from the title"]);
  await expect(title).toHaveValue("Keyboard order\nSecond title line");
  await page.keyboard.press("Alt+F10");
  await expect(
    page.getByRole("toolbar", { name: "Editor controls" }).locator(":focus"),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  await page.reload();
  await expect(paragraphs).toHaveText(["Start: Body from the title"]);
  await search.focus();
  await page.keyboard.press("Tab");
  await expect(title).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(editor).toBeFocused();
});

test("clicking the empty page canvas starts the first line without stealing title or search focus", async ({
  page,
}) => {
  await page.goto("/journal");
  const create = page.getByRole("button", { exact: true, name: "New page" });
  if (!(await create.isVisible()))
    await page
      .getByRole("button", { exact: true, name: "Toggle Sidebar" })
      .first()
      .click();
  const previous = page.url();
  await create.click();
  await expect(page).not.toHaveURL(previous);
  await page.reload();
  const title = page.getByPlaceholder("New page");
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  await expect(editor).toBeVisible();
  if (test.info().project.name === "mobile-webkit") {
    await expect(
      page.getByRole("toolbar", { name: "Editor controls" }),
    ).toBeVisible();
    await expect
      .poll(() =>
        page.locator("[data-app-container]").evaluate((panel) => {
          panel.scrollLeft = 100;
          return panel.scrollLeft;
        }),
      )
      .toBe(0);
  }
  await title.click();
  await expect(title).toBeFocused();
  await title.fill("Canvas focus");
  const canvas = page.locator("[data-page-writing-canvas]");
  await expect(canvas).toHaveCSS("cursor", "text");
  // This point is in the blank page below the first paragraph, not the text box.
  await canvas.click({ position: { x: 15, y: 280 } });
  await expect(editor).toBeFocused();
  await page.keyboard.insertText("First line from the canvas");
  await expect(
    editor.locator('[data-better-editor-body="paragraph"]'),
  ).toHaveText("First line from the canvas");
  await expect(title).toHaveValue("Canvas focus");
  const search = page.getByRole("button", {
    exact: true,
    name: "Search notes",
  });
  await search.click();
  const dialog = page.getByRole("dialog", {
    name: "Search your notebook",
  });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("combobox")).toBeFocused();
  const footer = dialog.locator('[data-slot="dialog-footer"]');
  await expect(footer).toHaveCSS("border-bottom-left-radius", "0px");
  await expect(footer).toHaveCSS("border-bottom-right-radius", "0px");
});
