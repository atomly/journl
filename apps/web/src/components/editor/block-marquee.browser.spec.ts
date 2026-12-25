import type { Locator, Page } from "@playwright/test";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";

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

/** Skip a test on phones, which have no mouse to drag with. */
const mouseOnly = (isMobile: boolean) =>
  test.skip(isMobile, "Selects with a mouse");

const selected = (editor: Locator) =>
  editor
    .locator("[data-block-selected] > * > [data-better-editor-body]")
    .filter({ visible: true });

test("dragging a box from blank space selects whole blocks", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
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
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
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
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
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

test("a drag from an empty block or beside a short line selects blocks", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
  const editor = await openPage(page);
  await page.keyboard.type("Short");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Below the empty line");
  const bodies = editor.locator('[data-better-editor-body="paragraph"]');
  await expect(bodies).toHaveText(["Short", "", "Below the empty line"]);
  const [short, empty, below] = [
    await box(bodies.nth(0)),
    await box(bodies.nth(1)),
    await box(bodies.nth(2)),
  ];
  const middle = short.x + short.width / 2;

  for (const start of [short, empty]) {
    await page.mouse.move(middle, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(middle + 40, below.y + below.height / 2, {
      steps: 6,
    });
    await expect(page.locator(".better-editor-marquee")).toBeVisible();
    await page.mouse.up();
    await expect(selected(editor)).toHaveCount(start === short ? 3 : 2);
    await page.keyboard.press("Escape");
  }

  // Close to the text, a drag still selects text.
  const end = await editor.getByText("Short").evaluate((body) => {
    const range = document.createRange();
    range.selectNodeContents(body);
    return range.getBoundingClientRect().right;
  });
  await page.mouse.move(end + 8, short.y + short.height / 2);
  await page.mouse.down();
  await page.mouse.move(short.x + 1, short.y + short.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(selected(editor)).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => getSelection()?.toString()))
    .toBe("Short");
});

test("a click beside a line or in an empty block puts the caret there", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
  const editor = await openPage(page);
  await page.keyboard.type("Short");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Last");
  const bodies = editor.locator('[data-better-editor-body="paragraph"]');
  const [short, empty] = [await box(bodies.nth(0)), await box(bodies.nth(1))];
  const middle = short.x + short.width / 2;
  await page.mouse.click(middle, empty.y + empty.height / 2);
  await page.keyboard.type("Filled");
  await page.mouse.click(middle, short.y + short.height / 2);
  await page.keyboard.type("er");
  await expect(bodies).toHaveText(["Shorter", "Filled", "Last"]);
  await page.mouse.dblclick(middle, short.y + short.height / 2);
  await page.keyboard.type("Word");
  await expect(bodies.first()).toHaveText("Word");
});

test("in the journal, only the entry beside the mouse is selected", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
  await page.goto("/journal");
  const entries = page.locator("[data-journal-entry]").filter({
    has: page.locator('[data-better-editor-body="paragraph"]', {
      hasText: /\S/,
    }),
  });
  const entry = entries.nth(1);
  await entry.scrollIntoViewIfNeeded();
  const body = entry
    .locator('[data-better-editor-body="paragraph"]')
    .filter({ hasText: /\S/ })
    .first();
  const [area, text] = [await box(entry), await box(body)];
  await page.mouse.move(area.x + area.width - 6, text.y + 2);
  await page.mouse.down();
  await page.mouse.move(text.x + 20, text.y + text.height - 2, { steps: 8 });
  await page.mouse.up();
  await expect(selected(entry)).not.toHaveCount(0);
  const all = await page.locator("[data-block-selected]").count();
  expect(await entry.locator("[data-block-selected]").count()).toBe(all);
});

test("a drag can start far outside the text, on both sides", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
  // Wide enough for margins, even if an earlier test left the assistant open.
  await page.setViewportSize({ height: 900, width: 2600 });
  const editor = await openPage(page);
  await writeSections(page);
  const panel = await box(page.locator("[data-app-container]"));
  const surface = await box(page.locator("[data-reading-surface]"));
  const first = await box(editor.getByText("Content one"));
  const last = await box(editor.getByText("Last line"));
  for (const x of [panel.x + 8, panel.x + panel.width - 24]) {
    // Outside the column of the note, not only outside its text.
    expect(x < surface.x || x > surface.x + surface.width).toBe(true);
    await page.mouse.move(x, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(last.x + 20, last.y + last.height / 2, { steps: 8 });
    await expect(page.locator(".better-editor-marquee")).toBeVisible();
    await page.mouse.up();
    await expect(selected(editor).last()).toHaveText("Last line");
    await expect(selected(editor).first()).toHaveText("Content one");

    // A click out there leaves the selection.
    await page.mouse.click(x, first.y);
    await expect(selected(editor)).toHaveCount(0);
  }
});

test("between two days, a drag selects in the day that it goes towards", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
  await page.setViewportSize({ height: 1000, width: 2000 });
  await page.goto("/journal");
  const written = page.locator("[data-journal-entry]").filter({
    has: page.locator('[data-better-editor-body="paragraph"]', {
      hasText: /\S/,
    }),
  });
  const day = written.nth(1);
  await day.scrollIntoViewIfNeeded();
  const root = day.locator("[data-better-editor-root]");
  const text = day
    .locator('[data-better-editor-body="paragraph"]')
    .filter({ hasText: /\S/ })
    .first();
  await expect(text).toBeVisible();
  const [area, target] = [await box(root), await box(text)];
  const panel = await box(page.locator("[data-app-container]"));
  await page.mouse.move(panel.x + 10, area.y - 4);
  await page.mouse.down();
  await page.mouse.move(target.x + 20, target.y + target.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(selected(day)).not.toHaveCount(0);
  const all = await page.locator("[data-block-selected]").count();
  expect(await day.locator("[data-block-selected]").count()).toBe(all);
});

test("a phone never draws a box", async ({ isMobile, page }) => {
  test.skip(!isMobile, "Phones only");
  const editor = await openPage(page);
  await page.keyboard.type("Short");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second");
  const short = await box(editor.getByText("Short"));
  // A phone reports a mouse press after a tap. It must not start a box.
  await editor.getByText("Short").evaluate(
    (body, { x, y }) => {
      const at = (type: string, clientX: number, clientY: number) =>
        body.dispatchEvent(
          new MouseEvent(type, {
            bubbles: true,
            buttons: 1,
            cancelable: true,
            clientX,
            clientY,
          }),
        );
      at("mousedown", x, y);
      at("mousemove", x + 30, y + 40);
    },
    { x: short.x + short.width - 10, y: short.y + 5 },
  );
  await expect(page.locator(".better-editor-marquee")).toHaveCount(0);
  await expect(selected(editor)).toHaveCount(0);
});
