import type { Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

async function openPage(page: Page) {
  await page.goto(`${home}/journal`);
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
  for (let left = 2; left >= 0; left--) {
    await collapse.first().click();
    await expect(collapse).toHaveCount(left);
  }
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
  await expect
    .poll(() => page.evaluate(() => getSelection()?.toString()))
    .toBeTruthy();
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
    await expect(selected(editor)).toHaveCount(0);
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
  await expect(bodies).toHaveText(["Short", "", "Last"]);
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

test("a drag can start far outside the text, on both sides", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
  // Wide enough for margins beside the note with the assistant open too.
  await page.setViewportSize({ height: 900, width: 2600 });
  const editor = await openPage(page);
  await writeSections(page);
  const panel = await box(page.locator("[data-app-container]"));
  const surface = await box(page.locator("[data-reading-surface]"));
  const first = await box(editor.getByText("Section one"));
  const last = await box(editor.getByText("Last line"));
  for (const x of [panel.x + 8, panel.x + panel.width - 24]) {
    // Outside the column of the note, not only outside its text.
    expect(x < surface.x || x > surface.x + surface.width).toBe(true);
    await page.mouse.move(x, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(last.x + 60, last.y + last.height / 2, { steps: 8 });
    await expect(page.locator(".better-editor-marquee")).toBeVisible();
    await page.mouse.up();
    await expect(selected(editor).last()).toHaveText("Last line");
    await expect(selected(editor).first()).toHaveText("Section one");

    // A click out there leaves the selection.
    await page.mouse.click(x, first.y);
    await expect(selected(editor)).toHaveCount(0);
  }
});

test.describe("in the journal", () => {
  // This account has writing on days that follow each other.
  test.use({ journalPagination: true });
  const pagination = `/w/${browserFixture.workspaces.paginationOwner}`;

  test("only the entry beside the mouse is selected", async ({
    isMobile,
    page,
  }) => {
    mouseOnly(isMobile);
    await page.goto(`${pagination}/journal/2020-01-31`);
    const entry = page.locator('[data-journal-day="2020-01-30"]');
    const body = entry.getByText("Pagination entry 2", { exact: true });
    await body.scrollIntoViewIfNeeded();
    const [area, text] = [await box(entry), await box(body)];
    await page.mouse.move(area.x + area.width - 6, text.y + 2);
    await page.mouse.down();
    await page.mouse.move(text.x + 20, text.y + text.height - 2, { steps: 8 });
    await page.mouse.up();
    await expect(selected(entry)).not.toHaveCount(0);
    const all = await page.locator("[data-block-selected]").count();
    expect(await entry.locator("[data-block-selected]").count()).toBe(all);
  });

  test("between two days, a drag selects in the day that it goes towards", async ({
    isMobile,
    page,
  }) => {
    mouseOnly(isMobile);
    await page.setViewportSize({ height: 1000, width: 2000 });
    await page.goto(`${pagination}/journal/2020-01-31`);
    const day = page.locator('[data-journal-day="2020-01-30"]');
    const root = day.locator("[data-better-editor-root]");
    const text = day.getByText("Pagination entry 2", { exact: true });
    await text.scrollIntoViewIfNeeded();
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
});

test("a drag from below the last block selects upwards", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
  const editor = await openPage(page);
  await writeSections(page);
  const first = await box(editor.getByText("Section three"));
  const last = await box(editor.getByText("Last line"));
  await page.mouse.move(last.x + 60, last.y + last.height + 60);
  await page.mouse.down();
  await page.mouse.move(first.x + 40, first.y + first.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(selected(editor)).toHaveText([
    "Section three",
    "Content three",
    "Last line",
  ]);
});

test("a drag at the edge of the page scrolls to more blocks", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
  await page.setViewportSize({ height: 500, width: 1280 });
  const editor = await openPage(page);
  for (let line = 1; line <= 25; line++) {
    await page.keyboard.type(`Line ${line}`);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type("The end");
  const panel = page.locator("[data-app-container]");
  const start = editor.getByText("Line 1", { exact: true });
  await panel.evaluate((element) => {
    element.scrollTop = 0;
  });
  const [area, first] = [await box(panel), await box(start)];
  // On the left, the button to add a block shows up under the mouse.
  const margin = first.x + first.width - 8;
  const before = await panel.evaluate((element) => element.scrollTop);
  await page.mouse.move(margin, first.y + first.height / 2);
  await page.mouse.down();
  // Holding the mouse still at the edge keeps the page moving.
  await page.mouse.move(first.x + 40, area.y + area.height - 6, { steps: 8 });
  await expect(selected(editor).last()).toHaveText("The end");
  await page.mouse.up();
  await expect(selected(editor)).toHaveCount(26);
  expect(await panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(
    before,
  );
});

test("titles, buttons and other text beside a note work as before", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
  const editor = await openPage(page);
  const marquee = page.locator(".better-editor-marquee");
  await writeSections(page);

  // The title is a field, and a drag selects its text.
  const title = page.getByPlaceholder("New page");
  await title.fill("A title to select");
  const field = await box(title);
  await page.mouse.move(field.x + 4, field.y + field.height / 2);
  await page.mouse.down();
  await page.mouse.move(field.x + 90, field.y + field.height / 2, { steps: 5 });
  await expect(marquee).toHaveCount(0);
  await page.mouse.up();
  await expect(title).toBeFocused();
  expect(
    await title.evaluate(
      (element) =>
        element instanceof HTMLTextAreaElement &&
        element.selectionEnd > element.selectionStart,
    ),
  ).toBe(true);
  await expect(selected(editor)).toHaveCount(0);

  // A press on a button that turns into a drag draws nothing.
  const button = await box(
    editor.getByRole("button", { name: "Collapse content" }).first(),
  );
  await page.mouse.move(button.x + 5, button.y + 5);
  await page.mouse.down();
  await page.mouse.move(button.x + 80, button.y + 90, { steps: 5 });
  await expect(marquee).toHaveCount(0);
  await page.mouse.up();
  await expect(selected(editor)).toHaveCount(0);
});

test("a page without an editor selects text as before", async ({
  isMobile,
  page,
}) => {
  mouseOnly(isMobile);
  await page.goto(`${home}/explore`);
  const heading = page
    .locator("[data-app-container]")
    .getByRole("heading")
    .first();
  const area = await box(heading);
  await page.mouse.move(area.x + 2, area.y + area.height / 2);
  await page.mouse.down();
  await page.mouse.move(area.x + 60, area.y + area.height / 2, { steps: 5 });
  await expect(page.locator(".better-editor-marquee")).toHaveCount(0);
  await page.mouse.up();
  expect(await page.evaluate(() => getSelection()?.toString())).toBeTruthy();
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
