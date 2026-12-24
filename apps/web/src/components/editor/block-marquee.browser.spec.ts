import type { Locator, Page } from "@playwright/test";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";

test.skip(({ isMobile }) => Boolean(isMobile), "Selects with a mouse");

async function openPage(page: Page) {
  await page.goto("/journal");
  await createPageFromSidebar(page);
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  await expect(editor).toBeEditable();
  await editor.click();
  return editor;
}

async function writeSections(page: Page) {
  for (const name of ["one", "two", "three"]) {
    await page.keyboard.type(`###> Section ${name}`);
    await page.keyboard.press("Enter");
    await page.keyboard.type(`Content ${name}`);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type("Last line");
}

async function box(locator: Locator) {
  const bounds = await locator.boundingBox();
  if (!bounds) throw new Error("The element is not on screen");
  return bounds;
}

/** Drag from the blank right margin beside one text to another text. */
async function drag(page: Page, editor: Locator, from: Locator, to: Locator) {
  const [area, start, end] = [
    await box(editor),
    await box(from),
    await box(to),
  ];
  const margin = area.x + area.width - 8;
  await page.mouse.move(margin, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + 60, end.y + end.height / 2, { steps: 8 });
}

const selected = (editor: Locator) =>
  editor
    .locator("[data-block-selected] > * > [data-better-editor-body]")
    .filter({ visible: true });

test("dragging a box from blank space selects whole blocks", async ({
  page,
}) => {
  const editor = await openPage(page);
  await writeSections(page);
  await drag(
    page,
    editor,
    editor.getByText("Section one"),
    editor.getByText("Content two"),
  );
  await expect(page.locator(".better-editor-marquee")).toBeVisible();
  await expect(selected(editor)).toHaveText([
    "Section one",
    "Content one",
    "Section two",
    "Content two",
  ]);
  await page.mouse.up();
  await expect(page.locator(".better-editor-marquee")).toHaveCount(0);
  await page.keyboard.press("Backspace");
  await expect(editor.getByText(/ (one|two)$/)).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor.getByText(/ (one|two)$/)).toHaveCount(4);

  await drag(
    page,
    editor,
    editor.getByText("Section one"),
    editor.getByText("Section two"),
  );
  await page.mouse.up();
  await expect(selected(editor)).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(selected(editor)).toHaveCount(0);
  await page.keyboard.type("My ");
  await expect(editor.getByText("My Section one")).toBeVisible();
});

test("one arrow opens every selected toggle, with its content selected", async ({
  page,
}) => {
  const editor = await openPage(page);
  await writeSections(page);
  const collapse = editor.getByRole("button", { name: "Collapse content" });
  const expand = editor.getByRole("button", { name: "Expand content" });
  for (let left = 3; left > 0; left--) await collapse.first().click();
  await expect(expand).toHaveCount(3);
  await drag(
    page,
    editor,
    editor.getByText("Section one"),
    editor.getByText("Section three"),
  );
  await page.mouse.up();
  await expect(selected(editor)).toHaveCount(3);
  await expand.nth(1).click();
  await expect(selected(editor)).toHaveText([
    "Section one",
    "Content one",
    "Section two",
    "Content two",
    "Section three",
    "Content three",
  ]);
  await collapse.first().click();
  await expect(selected(editor)).toHaveCount(3);
});

test("a click on blank space clears the selection, and text still selects", async ({
  page,
}) => {
  const editor = await openPage(page);
  await writeSections(page);
  const first = editor.getByText("Content one");
  await drag(page, editor, first, editor.getByText("Section two"));
  await page.mouse.up();
  await expect(selected(editor)).not.toHaveCount(0);
  const [area, start] = [await box(editor), await box(first)];
  await page.mouse.click(area.x + area.width - 8, start.y + 5);
  await expect(selected(editor)).toHaveCount(0);

  await page.mouse.move(start.x + 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + 60, start.y + start.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(selected(editor)).toHaveCount(0);
  expect(await page.evaluate(() => getSelection()?.toString())).toBeTruthy();
});
