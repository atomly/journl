import { expect, type Locator, type Page } from "@playwright/test";

/**
 * What a person sees and does in an editor.
 *
 * Browser tests have to pass on any editor that works the same for the writer.
 * So they find text by role, label, words and HTML elements, and never by the
 * classes, data attributes or objects of the editor that shows it.
 */

/** The text of a page that can be edited now. */
export function pageEditor(page: Page): Locator {
  return page.getByRole("textbox", { exact: true, name: "Document editor" });
}

/** The first text of a page, also while it can't be edited. */
export function pageText(page: Page): Locator {
  return pageEditor(page)
    .or(page.getByRole("document", { exact: true, name: "Document content" }))
    .first();
}

/**
 * Lines of writing: paragraphs, list items, headings, quotes and code. What a
 * card says about its note or website is not writing.
 */
export function lines(editor: Locator): Locator {
  return editor.locator(
    ":is(p, h1, h2, h3, h4, h5, h6, blockquote, pre):not(article *)",
  );
}

/** The address of a link, whether it is written with its host or without. */
export function leadsTo(path: string): RegExp {
  return new RegExp(`^(https?://[^/]+)?${path}$`);
}

/**
 * The lines as they look, from top to bottom: two spaces for each level that
 * they are indented, and their bullet or number. Without the cells of tables.
 *
 * @example `["Shopping", "  • Milk", "  • Bread"]`
 */
export function outline(editor: Locator): Promise<string[]> {
  return lines(editor).evaluateAll((items) => {
    const levels: number[] = [];
    return items
      .filter((item) => item.getClientRects().length && !item.closest("td, th"))
      .map((item) => {
        const { left } = item.getBoundingClientRect();
        while (levels.length > 1 && left < (levels.at(-1) ?? 0) - 2)
          levels.pop();
        if (!levels.length || left > (levels.at(-1) ?? 0) + 2)
          levels.push(left);
        const { content } = getComputedStyle(item, "::before");
        const marker =
          content === "none" || content === "normal"
            ? ""
            : `${content.replace(/["\s]/g, "")} `;
        return `${"  ".repeat(levels.length - 1)}${marker}${item.textContent}`;
      });
  });
}

/** Wait until the lines look like this. See {@link outline}. */
export async function expectOutline(editor: Locator, expected: string[]) {
  await expect.poll(() => outline(editor)).toEqual(expected);
}

/** The text of the line with the caret, or nothing while text is selected. */
export function caretLine(editor: Locator): Promise<string | undefined> {
  return editor.evaluate((root) => {
    const selection = getSelection();
    const { anchorNode } = selection ?? {};
    if (!selection?.isCollapsed || !anchorNode || !root.contains(anchorNode))
      return;
    const element =
      anchorNode instanceof Element ? anchorNode : anchorNode.parentElement;
    return element?.closest("p, h1, h2, h3, h4, h5, h6, blockquote, pre")
      ?.textContent;
  });
}

/**
 * Give the editor time to follow what the browser did, before the next key or
 * click. An editor hears a moment later that the selection has changed, and may
 * put its own one back shortly after it gets the focus. A test is faster than
 * that, and a person never is.
 */
export async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        setTimeout(
          () =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          50,
        ),
      ),
  );
}

/** The selected text, with single spaces between words and lines. */
export function selectedText(page: Page): Promise<string> {
  return page.evaluate(
    () => getSelection()?.toString().replace(/\s+/g, " ").trim() ?? "",
  );
}

/** Wait until this is selected, and the editor knows it. */
export async function expectSelected(page: Page, text: string) {
  await expect.poll(() => selectedText(page)).toBe(text);
  await settle(page);
}

/** Where the text of a line starts and ends on screen. */
function textEnds(line: Locator) {
  return line.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const rects = [...range.getClientRects()].filter(({ height }) => height);
    const [first, last] = [rects.at(0), rects.at(-1)];
    if (!first || !last) throw new Error("The line has no text");
    return {
      end: { x: last.right, y: last.top + last.height / 2 },
      start: { x: first.left, y: first.top + first.height / 2 },
    };
  });
}

/** Select from the start of one line to the end of another, with the mouse. */
export async function selectLines(from: Locator, to: Locator = from) {
  const page = from.page();
  await from.scrollIntoViewIfNeeded();
  const { start } = await textEnds(from);
  const { end } = await textEnds(to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x - 4, end.y, { steps: 6 });
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  const texts = [await from.innerText(), await to.innerText()].map((text) =>
    text.replace(/\s+/g, " ").trim(),
  );
  await expect
    .poll(async () => {
      const text = await selectedText(page);
      return text.startsWith(texts[0] ?? "") && text.endsWith(texts[1] ?? "");
    })
    .toBe(true);
  await settle(page);
}

/**
 * Put the caret in a line, after this many characters. Without a number it
 * goes to the end. The Home and End keys differ per platform.
 */
export async function placeCaret(line: Locator, characters?: number) {
  const hadFocus = await line.evaluate(
    (element) =>
      document.activeElement === element.closest("[contenteditable=true]"),
  );
  await line.click();
  await settle(line.page());
  // For 200 ms after it gets the focus, the editor can take a caret at the very
  // start for one that the browser put there, and moves it back.
  if (!hadFocus) await line.page().waitForTimeout(200);
  await line.evaluate((element, characters) => {
    if (characters === undefined) {
      getSelection()?.collapse(element, element.childNodes.length);
      return;
    }
    const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let rest = characters;
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const { length } = node.textContent ?? "";
      if (rest <= length) {
        getSelection()?.collapse(node, rest);
        return;
      }
      rest -= length;
    }
    getSelection()?.collapse(element, 0);
  }, characters);
  await settle(line.page());
}

/** Put the caret at the end of a line. */
export const placeCaretAtEnd = (line: Locator) => placeCaret(line);

/** Drag a box around blocks, which selects each of them as a whole. */
export async function selectBlocks(first: Locator, last: Locator) {
  const page = first.page();
  const area = await pageEditor(page).boundingBox();
  const top = await first.boundingBox();
  const bottom = await last.boundingBox();
  if (!area || !top || !bottom) throw new Error("A block is not on screen");
  await page.mouse.move(area.x + area.width - 8, top.y + top.height / 2);
  await page.mouse.down();
  await page.mouse.move(bottom.x + 20, bottom.y + bottom.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await settle(page);
}

/** What copying the selection gives to another app. */
export function copied(
  editor: Locator,
  type: "text/html" | "text/plain" = "text/plain",
): Promise<string> {
  return editor.evaluate((element, type) => {
    const clipboardData = new DataTransfer();
    element.dispatchEvent(
      new ClipboardEvent("copy", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      }),
    );
    return clipboardData.getData(type).trim();
  }, type);
}

/** Cut the selection, and return what another app would get. */
export function cut(
  editor: Locator,
): Promise<{ "text/html": string; "text/plain": string }> {
  return editor.evaluate((element) => {
    const clipboardData = new DataTransfer();
    element.dispatchEvent(
      new ClipboardEvent("cut", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      }),
    );
    return {
      "text/html": clipboardData.getData("text/html"),
      "text/plain": clipboardData.getData("text/plain"),
    };
  });
}

/** Paste this content, as copied from another app. */
export async function paste(
  editor: Locator,
  content: { "text/html"?: string; "text/plain": string },
) {
  await editor.evaluate((element, content) => {
    const clipboardData = new DataTransfer();
    for (const [type, value] of Object.entries(content))
      clipboardData.setData(type, value);
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      }),
    );
  }, content);
}

/** The cells that look selected. */
export function selectedCells(table: Locator): Promise<string[]> {
  return table.locator("td, th").evaluateAll((cells) =>
    cells
      .filter((cell) => {
        const { backgroundColor, content } = getComputedStyle(cell, "::after");
        return content !== "none" && backgroundColor !== "rgba(0, 0, 0, 0)";
      })
      .map((cell) => cell.textContent ?? ""),
  );
}

/** Wait until this many cells look selected. */
export async function expectSelectedCells(table: Locator, count: number) {
  await expect
    .poll(async () => (await selectedCells(table)).length)
    .toBe(count);
}

/** The part of a table that scrolls sideways. */
export async function tableScroller(table: Locator) {
  return await table.evaluateHandle((element) => {
    for (let node = element.parentElement; node; node = node.parentElement)
      if (/auto|scroll/.test(getComputedStyle(node).overflowX)) return node;
    throw new Error("The table does not scroll");
  });
}

/**
 * The lines in a note that show where something will be dropped.
 *
 * They are drawn for the eye only, without a role or a name. So look for them
 * as the eye does: thin, colored, on top of the page, and never in the way of
 * the pointer.
 */
export function dropLines(page: Page) {
  return page.evaluate(() => {
    const notes = [
      ...document.querySelectorAll(
        "[role=textbox][aria-label='Document editor']",
      ),
    ].map((note) => note.getBoundingClientRect());
    return [...document.querySelectorAll("body *")].flatMap((element) => {
      const { height, width, x, y } = element.getBoundingClientRect();
      const thin =
        (height > 0 && height <= 4 && width >= 40) ||
        (width > 0 && width <= 4 && height >= 12);
      // The page tree draws thin lines too, so look at notes only.
      const inNote = notes.some(
        (note) =>
          x + width / 2 >= note.left &&
          x + width / 2 <= note.right &&
          y >= note.top - 20 &&
          y <= note.bottom + 20,
      );
      if (!thin || !inNote) return [];
      const style = getComputedStyle(element);
      return /absolute|fixed/.test(style.position) &&
        style.pointerEvents === "none" &&
        style.backgroundColor !== "rgba(0, 0, 0, 0)"
        ? [{ height, width, x, y }]
        : [];
    });
  });
}

/** Wait until exactly one line shows where the drop goes, and return it. */
export async function expectDropLine(page: Page) {
  await expect.poll(async () => (await dropLines(page)).length).toBe(1);
  const [line] = await dropLines(page);
  if (!line) throw new Error("The drop line is gone");
  return line;
}

/** Wait until nothing shows a place to drop. */
export async function expectNoDropLine(page: Page) {
  await expect.poll(() => dropLines(page)).toEqual([]);
}

/** The line around the block of an element. It shows when the block is selected. */
export function frameOf(element: Locator): Promise<string> {
  return element.evaluate((node) => {
    const block = node.closest("[data-better-editor-block]");
    if (!block) throw new Error("It is not in a block");
    return getComputedStyle(block).outline;
  });
}

/** The color of these words. */
export function colorOf(text: Locator): Promise<string> {
  return text.evaluate((node) => getComputedStyle(node).color);
}

/** The header's words for whether writing is saved. */
export function saveStatus(page: Page): Locator {
  return page.locator("header").getByRole("status");
}

/** Pick something from the "…" beside the date of a journal entry. */
export async function pickEntryAction(page: Page, date: string, name: string) {
  await page
    .locator(`[data-journal-day="${date}"]`)
    .getByRole("button", { exact: true, name: "Entry actions" })
    .click();
  await page.getByRole("menuitem", { exact: true, name }).click();
}

/** The button that adds a block. It goes along with a mouse in the margin. */
export function addBlockButton(page: Page): Locator {
  return page.getByRole("button", { exact: true, name: "Add block" });
}

/** The button next to a block that drags it and opens its menu. */
export function blockHandle(page: Page): Locator {
  return page.getByRole("button", { exact: true, name: "Block actions" });
}

/** What the handle opens on a phone: the actions for its block. */
export function blockBar(page: Page): Locator {
  return page.getByRole("dialog", { exact: true, name: "Block actions" });
}

/**
 * Wait until a panel can be used. On a phone it is visible as soon as it starts
 * to slide in from below the screen, and it takes the focus a moment later. A
 * tap before that can miss what it is for, and Escape can miss the panel.
 */
export async function expectPanelOpen(panel: Locator) {
  await expect(panel).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      panel.evaluate((element) => ({
        focused: element.contains(document.activeElement),
        moving: element.getAnimations().length > 0,
      })),
    )
    .toEqual({ focused: true, moving: false });
}

/** Wait until the bar with the actions for a block can be used. */
export const expectBarOpen = (page: Page) => expectPanelOpen(blockBar(page));

/**
 * An action for a block, in what its handle opened: a menu, or the bar of a
 * phone.
 */
export function blockAction(page: Page, name: string): Locator {
  return page
    .getByRole("menuitem", { exact: true, name })
    .or(blockBar(page).getByRole("button", { exact: true, name }));
}

/** Close what the handle opened. The bar of a phone stays open after an action. */
export async function closeBlockActions(page: Page) {
  if (await blockBar(page).isVisible()) await page.keyboard.press("Escape");
  await expect(blockBar(page)).toHaveCount(0);
  await expect(page.getByRole("menu")).toHaveCount(0);
}

/**
 * Wait until the handle is beside this line. With a mouse, it is as tall as the
 * block with all that is inside it, so only its start tells which line it is.
 */
export async function expectHandleBeside(line: Locator) {
  const handle = blockHandle(line.page());
  await expect
    .poll(async () => {
      const grip = await handle.boundingBox();
      const row = await line.boundingBox();
      if (!grip || !row) return false;
      const center = grip.y + Math.min(grip.height, 44) / 2;
      return center >= row.y && center <= row.y + row.height;
    })
    .toBe(true);
}

type Box = { height: number; left: number; top: number; width: number };
declare global {
  interface Window {
    /** Each place that a line, table or card of the note had, by its text. */
    boxesSeen?: Record<string, Box[]>;
  }
}

/**
 * Note where every line, table and card is, in each frame from now on.
 *
 * @returns A check that none of them moved or changed its size.
 */
export async function watchLayout(page: Page) {
  await page.evaluate(() => {
    const seen: Record<string, Box[]> = {};
    window.boxesSeen = seen;
    const look = () => {
      if (window.boxesSeen !== seen) return;
      const parts = document.querySelectorAll(
        ":is([role=textbox], [role=document]) :is(p, h1, h2, h3, h4, h5, h6, blockquote, pre, table, article, hr)",
      );
      for (const [index, part] of [...parts]
        .filter((part) => part.getClientRects().length)
        .entries()) {
        const { height, left, top, width } = part.getBoundingClientRect();
        const name = `${index} ${part.tagName} ${part.textContent}`;
        seen[name] ??= [];
        const boxes = seen[name];
        const last = boxes.at(-1);
        const moved =
          !last ||
          Math.abs(last.height - height) > 0.5 ||
          Math.abs(last.left - left) > 0.5 ||
          Math.abs(last.top - top) > 0.5 ||
          Math.abs(last.width - width) > 0.5;
        if (moved) boxes.push({ height, left, top, width });
      }
      requestAnimationFrame(look);
    };
    look();
  });
  return async () => {
    // Give a late change the time to happen.
    await page.waitForTimeout(500);
    const seen = await page.evaluate(() => window.boxesSeen ?? {});
    expect(Object.keys(seen).length).toBeGreaterThan(0);
    for (const [name, boxes] of Object.entries(seen))
      expect(boxes, `${name} moved`).toHaveLength(1);
  };
}
