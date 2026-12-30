import type { Locator, Page } from "@playwright/test";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import {
  block,
  documentOf,
  openNote,
  saveBlocks,
} from "~/testing/browser/document-writer";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";
import {
  blockHandle,
  expectHandleBeside,
  lines,
  pageEditor,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;
const day = "2020-01-26";

declare global {
  interface Window {
    /** Where the title, text and toolbar began and ended, in each drawing. */
    edgesSeen?: Record<"text" | "title" | "toolbar", string[]>;
  }
}

test.use({ journalPagination: true });

const note = () => [
  block("paragraph", "Pack the tent and the stove."),
  block("checkListItem", "Buy maps"),
  block("bulletListItem", "Food", {
    children: [block("bulletListItem", "Bread and cheese")],
  }),
];

const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error("The part is not on the page");
  return box;
};

/** Where the parts of a note begin and end, and how its handle looks. */
async function layoutOf(page: Page, surface: Locator, editor: Locator) {
  const text = editor.getByText("Pack the tent and the stove.");
  await text.tap();
  await expectHandleBeside(text);
  const [title, line, toolbar] = [
    await boxOf(
      surface.locator("textarea, h2").filter({ visible: true }).first(),
    ),
    await boxOf(lines(editor).first()),
    await boxOf(surface.getByRole("toolbar", { name: "Editor controls" })),
  ];
  const handle = await boxOf(blockHandle(page));
  const dots = await boxOf(blockHandle(page).locator("svg"));
  const box = await blockHandle(page).evaluate((button) => {
    const menu = button.closest(".better-editor-side-menu");
    if (!menu) throw new Error("The handle is not in its menu");
    const { backgroundColor, boxShadow } = getComputedStyle(menu);
    return { backgroundColor, boxShadow };
  });
  return {
    dots: { left: dots.x, level: dots.y - line.y, size: dots.width },
    handle: { box, end: handle.x + handle.width, left: handle.x },
    text: { left: line.x, right: line.x + line.width },
    title: title.x,
    toolbar: { left: toolbar.x, right: toolbar.x + toolbar.width },
  };
}

test("a page has the margins and the handle of the journal on a phone", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "The margins of a phone");
  await page.goto(`${home}/journal/${day}`);
  const entry = journalEditor(page, day);
  await expect(entry).toBeEditable();
  await saveBlocks(page, await documentOf(page, day), note());
  await expect(lines(entry)).toHaveCount(4);
  const inJournal = await layoutOf(
    page,
    page.locator(`[data-journal-day="${day}"]`),
    entry,
  );

  const editor = await openNote(page, note());
  const inPage = await layoutOf(
    page,
    page.locator("[data-reading-surface]"),
    editor,
  );

  expect(inPage.title).toBe(inJournal.title);
  expect(inPage.text).toEqual(inJournal.text);
  expect(inPage.title).toBe(inPage.text.left);
  expect(inPage.toolbar).toEqual(inJournal.toolbar);
  expect(inPage.toolbar.left).toBe(inPage.text.left);
  expect(inPage.handle).toEqual(inJournal.handle);
  expect(inPage.dots.left).toBe(inJournal.dots.left);
  expect(inPage.dots.size).toBe(18);
  expect(inPage.handle.end).toBeLessThanOrEqual(inPage.text.left);
});

test("a tap on the first letter reaches the text, also with the handle beside it", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "The handle of a phone");
  const tapsFirstLetter = async (editor: Locator) => {
    const line = lines(editor).first();
    await line.tap();
    await expectHandleBeside(line);
    // The left edge of the letter is closest to the handle.
    const { height, x, y } = await boxOf(line);
    await page.touchscreen.tap(x + 1, y + height / 2);
    await page.keyboard.insertText("Now: ");
    await expect(line).toHaveText("Now: Pack");
    await expect(page.getByRole("menu")).toHaveCount(0);
  };
  await tapsFirstLetter(await openNote(page, [block("paragraph", "Pack")]));

  await page.goto(`${home}/journal/${day}`);
  const entry = journalEditor(page, day);
  await expect(entry).toBeEditable();
  await saveBlocks(page, await documentOf(page, day), [
    block("paragraph", "Pack"),
  ]);
  await expect(lines(entry)).toHaveText(["Pack"]);
  await tapsFirstLetter(entry);
});

test("a finger on a check box checks it, also with the handle beside it", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "The handle of a phone");
  const editor = await openNote(page, note());
  const item = editor.getByText("Buy maps");
  await item.tap();
  await expectHandleBeside(item);
  const checkbox = editor.getByRole("checkbox");
  // Its left edge is closest to the handle.
  await checkbox.tap({ position: { x: 2, y: 8 } });
  await expect(checkbox).toBeChecked();
});

test("a page loads on a phone without moving sideways", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "The margins of a phone");
  await page.addInitScript(() => {
    const seen: NonNullable<Window["edgesSeen"]> = {
      text: [],
      title: [],
      toolbar: [],
    };
    window.edgesSeen = seen;
    const note = (name: keyof typeof seen, selector: string) => {
      const part = document.querySelector(selector);
      if (!part) return;
      const { left, right, width } = part.getBoundingClientRect();
      if (!width) return;
      const { paddingLeft, paddingRight } = getComputedStyle(part);
      const edges = `${left + Number.parseFloat(paddingLeft)} to ${right - Number.parseFloat(paddingRight)}`;
      if (!seen[name].includes(edges)) seen[name].push(edges);
    };
    new MutationObserver(() => {
      note("title", "[data-editor-heading]");
      note("text", "[data-editor-skeleton-body], .better-editor-tiptap");
      note(
        "toolbar",
        "[data-editor-skeleton-toolbar], .journl-editor-toolbar-row",
      );
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(`${home}/pages/${fixtureId(980)}`);
  await expect(pageEditor(page)).toBeEditable();
  await expect(
    page.getByRole("toolbar", { name: "Editor controls" }),
  ).toBeVisible();
  const seen = await page.evaluate(() => window.edgesSeen);
  expect(seen?.title, "The title moved").toHaveLength(1);
  expect(seen?.text, "The text moved").toHaveLength(1);
  expect(seen?.toolbar, "The toolbar moved").toHaveLength(1);
});
