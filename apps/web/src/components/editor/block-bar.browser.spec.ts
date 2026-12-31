import type { Locator, Page } from "@playwright/test";
import {
  block,
  createNote,
  openNote,
  pointsTo,
  saveBlocks,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  blockBar,
  blockHandle,
  expectBarOpen,
  expectHandleBeside,
  expectOutline,
  lines,
  pageEditor,
  selectLines,
} from "~/testing/browser/writing";

test.beforeEach(({ isMobile }) => {
  test.skip(!isMobile, "A computer has a menu instead of the bar");
});

const action = (page: Page, name: string) =>
  blockBar(page).getByRole("button", { exact: true, name });

/** Tap a line, and then its handle. */
async function openBar(line: Locator) {
  const page = line.page();
  await line.tap();
  await expectHandleBeside(line);
  await blockHandle(page).tap();
  await expectBarOpen(page);
}

const note = () => [
  block("paragraph", "Tea"),
  block("paragraph", "Bread"),
  block("paragraph", "Jam"),
];

const actions = [
  { after: ["Bread", "Tea", "Jam"], name: "Move block up" },
  { after: ["Tea", "Jam", "Bread"], name: "Move block down" },
  { after: ["Tea", "  Bread", "Jam"], name: "Indent" },
  { after: ["Tea", "Bread", "Bread", "Jam"], name: "Duplicate block" },
];

for (const { after, name } of actions)
  test(`“${name}” in the bar changes the note, and Undo brings it back`, async ({
    page,
  }) => {
    const editor = await openNote(page, note());
    await openBar(lines(editor).nth(1));
    await action(page, name).tap();
    await expectOutline(editor, after);
    await action(page, "Undo").tap();
    await expectOutline(editor, ["Tea", "Bread", "Jam"]);
    await expect(blockBar(page)).toBeVisible();
  });

test("“Outdent” works where a block is inside another one", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", "Tea", { children: [block("paragraph", "Milk")] }),
  ]);
  await openBar(lines(editor).nth(1));
  await expect(action(page, "Indent")).toBeDisabled();
  await action(page, "Outdent").tap();
  await expectOutline(editor, ["Tea", "Milk"]);
  await expect(action(page, "Outdent")).toBeDisabled();
  await action(page, "Undo").tap();
  await expectOutline(editor, ["Tea", "  Milk"]);
});

test("the bar stays open for three moves, and the keyboard stays closed", async ({
  page,
}) => {
  const editor = await openNote(page, [...note(), block("paragraph", "Honey")]);
  await openBar(lines(editor).first());
  await expect(action(page, "Move block up")).toBeDisabled();
  for (const order of [
    ["Bread", "Tea", "Jam", "Honey"],
    ["Bread", "Jam", "Tea", "Honey"],
    ["Bread", "Jam", "Honey", "Tea"],
  ]) {
    await action(page, "Move block down").tap();
    await expectOutline(editor, order);
    // The keyboard of a phone is open while the note has the focus.
    await expect(editor).not.toBeFocused();
  }
  await expect(action(page, "Move block down")).toBeDisabled();
  await expect(blockBar(page)).toBeVisible();
});

test("“Turn into” and “Color” open inside the bar", async ({ page }) => {
  const editor = await openNote(page, note());
  const line = lines(editor).nth(1);
  await openBar(line);
  await action(page, "Turn into").tap();
  await expect(action(page, "Text")).toHaveAttribute("aria-pressed", "true");
  await action(page, "Back").tap();
  await action(page, "Turn into").tap();
  await action(page, "Heading 2").tap();
  await expect(editor.locator("h2")).toHaveText("Bread");
  // One choice is enough here, so the actions are back.
  await action(page, "Turn into").tap();
  await expect(action(page, "Heading 2")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await action(page, "Back").tap();

  await action(page, "Color").tap();
  await action(page, "Text red").tap();
  await expect(action(page, "Text red")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await blockBar(page).getByRole("tab", { name: "Highlight" }).tap();
  await action(page, "Highlight blue").tap();
  await expect(editor.locator("h2")).toHaveAttribute(
    "style",
    /text-red.*background-blue/,
  );
  await action(page, "Back").tap();
  for (const _ of ["highlight", "text color", "heading"])
    await action(page, "Undo").tap();
  await expect(editor.locator("h2")).toHaveCount(0);
  await expect(line).toHaveText("Bread");
});

test("the block has a frame, and no tint while someone picks a color", async ({
  page,
}) => {
  const editor = await openNote(page, note());
  const box = editor.locator('[data-block-type="paragraph"]').nth(1);
  const frame = () =>
    box.evaluate((node) => getComputedStyle(node).outlineStyle);
  const tint = () =>
    box.evaluate((node) => getComputedStyle(node).backgroundImage);
  await openBar(lines(editor).nth(1));
  await expect.poll(frame).toBe("solid");
  await expect.poll(tint).not.toBe("none");
  await action(page, "Color").tap();
  await expect.poll(tint).toBe("none");
  expect(await frame()).toBe("solid");
  await page.keyboard.press("Escape");
  await expect.poll(frame).toBe("none");
});

test("“Delete” and “Copy link” close the bar", async ({ page }) => {
  const editor = await openNote(page, note());
  await openBar(lines(editor).nth(1));
  await action(page, "Copy block link").tap();
  await expect(blockBar(page)).toHaveCount(0);
  await expect(page.getByText("Link copied")).toBeVisible();
  await openBar(lines(editor).nth(1));
  await action(page, "Delete block").tap();
  await expect(blockBar(page)).toHaveCount(0);
  await expectOutline(editor, ["Tea", "Jam"]);
  await expect(editor).not.toBeFocused();
});

test("a message leaves the bar free", async ({ page }) => {
  const editor = await openNote(page, note());
  await openBar(lines(editor).nth(1));
  // Wait inside the page, because the message only shows for two seconds.
  const message = page.waitForFunction(() => {
    const element = document.querySelector('[data-slot="toast"]');
    if (!element || element.hasAttribute("data-starting-style")) return;
    if (element.getAnimations().length) return;
    const { bottom, height, top } = element.getBoundingClientRect();
    return { bottom, height, top };
  });
  await action(page, "Copy block link").tap();
  const place = await (await message).jsonValue();
  if (!place) throw new Error("The message is not on screen");
  expect(place.height).toBeGreaterThan(0);
  expect(place.top).toBeGreaterThanOrEqual(0);
  await openBar(lines(editor).nth(1));
  const bar = await blockBar(page).boundingBox();
  expect(bar?.y).toBeGreaterThan(place.bottom);
  await action(page, "Delete block").tap();
  await expectOutline(editor, ["Tea", "Jam"]);
});

/** A finger on the bar that goes this far down, or up. It stays there, or lets go. */
async function swipe(page: Page, to: number, end: "hold" | "let go") {
  const box = await blockBar(page).boundingBox();
  if (!box) throw new Error("The bar is not on screen");
  await blockBar(page).evaluate(
    async (element, { end, to, x, y }) => {
      const target = document.elementFromPoint(x, y) ?? element;
      const steps: [type: string, by: number][] = [
        ["touchstart", 0],
        ["touchmove", to * 0.2],
        ["touchmove", to * 0.5],
        ["touchmove", to],
      ];
      if (end === "let go") steps.push(["touchend", to]);
      for (const [type, by] of steps) {
        const point = {
          clientX: x,
          clientY: y + by,
          identifier: 1,
          pageX: x,
          pageY: y + by,
          target,
        };
        const event = new TouchEvent(type, { bubbles: true, cancelable: true });
        const touching = type === "touchend" ? [] : [point];
        Object.defineProperties(event, {
          changedTouches: { value: [point] },
          targetTouches: { value: touching },
          touches: { value: touching },
        });
        target.dispatchEvent(event);
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    },
    { end, to, x: box.x + box.width / 2, y: box.y + 8 },
  );
}

/** The colors at the bottom of the screen, beside the buttons of the bar. */
async function colorsAtBottom(page: Page) {
  const size = page.viewportSize();
  if (!size) throw new Error("The page has no size");
  const image = await page.screenshot({
    clip: { height: 6, width: 2, x: 3, y: size.height - 6 },
  });
  return page.evaluate(
    async (bytes) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Can't read the picture");
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      const colors = new Set<string>();
      for (let pixel = 0; pixel < data.length; pixel += 4)
        colors.add(data.slice(pixel, pixel + 3).join(" "));
      return [...colors];
    },
    [...image],
  );
}

test("the bar goes on below the screen when a finger pulls it up", async ({
  page,
}) => {
  const editor = await openNote(page, note());
  const pageColors = await colorsAtBottom(page);
  await openBar(lines(editor).nth(1));
  const top = async () => (await blockBar(page).boundingBox())?.y ?? 0;
  const [color, ...others] = await colorsAtBottom(page);
  expect(others).toEqual([]);
  expect(pageColors).not.toContain(color);
  const before = await top();
  await swipe(page, -400, "hold");
  await expect.poll(top).toBeLessThan(before - 10);
  expect(await colorsAtBottom(page)).toEqual([color]);
});

const waysToClose: Record<string, (page: Page) => Promise<void>> = {
  "a second tap on the handle": (page) => blockHandle(page).tap(),
  "a swipe down": (page) => swipe(page, 110, "let go"),
  "a tap beside it": (page) => lines(pageEditor(page)).first().tap(),
  Escape: (page) => page.keyboard.press("Escape"),
};

for (const [name, close] of Object.entries(waysToClose))
  test(`${name} closes the bar`, async ({ page }) => {
    const editor = await openNote(page, note());
    const ask = page.getByRole("button", { name: "Toggle Chat Drawer" });
    await expect(ask).toBeVisible();
    await openBar(lines(editor).nth(1));
    await expect(ask).toBeHidden();
    await close(page);
    await expect(blockBar(page)).toHaveCount(0);
    await expect(ask).toBeVisible();
    await expectOutline(editor, ["Tea", "Bread", "Jam"]);
  });

test("the last line of a long note is above the bar", async ({ page }) => {
  const editor = await openNote(
    page,
    Array.from({ length: 40 }, (_, index) =>
      block("paragraph", `Line ${index + 1}`),
    ),
  );
  const last = lines(editor).last();
  const gap = async () => {
    const line = await last.boundingBox();
    const top = await blockBar(page).boundingBox();
    return line && top ? top.y - (line.y + line.height) : -1;
  };
  await openBar(last);
  await expect.poll(gap).toBeGreaterThan(0);
  // This list is higher than the actions.
  await action(page, "Turn into").tap();
  await expect.poll(gap).toBeGreaterThan(0);
});

test("a table and a card have a button of their own", async ({ page }) => {
  const { documentId } = await createNote(page, "The seed list");
  const { documentId: to, url } = await createNote(page);
  const cell = (content: string) => ({ content, type: "tableCell" });
  await saveBlocks(page, to, [
    block("referenceCard", undefined, { props: pointsTo({ documentId }) }),
    block("table", {
      rows: [{ cells: [cell("Tea"), cell("Bread")] }],
      type: "tableContent",
    }),
    block("paragraph", "Below"),
  ]);
  await page.goto(url);
  const editor = pageEditor(page);
  await expect(editor).toBeEditable();

  await openBar(lines(editor).last());
  await expect(action(page, "Table")).toHaveCount(0);
  await expect(action(page, "Display as")).toHaveCount(0);

  await editor.getByRole("cell", { name: "Tea" }).tap();
  await expect(blockBar(page)).toHaveCount(0);
  await expectHandleBeside(editor.getByRole("table"));
  await blockHandle(page).tap();
  await expectBarOpen(page);
  await action(page, "Table").tap();
  await expect(
    blockBar(page).getByRole("group", { name: "Rows" }),
  ).toBeVisible();
  await action(page, "Insert row below").tap();
  await expect(editor.getByRole("row")).toHaveCount(2);
  await action(page, "Insert column right").tap();
  await expect(editor.getByRole("cell")).toHaveCount(6);
  await action(page, "Back").tap();
  await action(page, "Undo").tap();
  await action(page, "Undo").tap();
  await expect(editor.getByRole("cell")).toHaveCount(2);
  await action(page, "Delete table").tap();
  await expect(editor.getByRole("table")).toHaveCount(0);

  const card = editor.getByRole("article");
  await expect(card).toBeVisible();
  const place = await card.boundingBox();
  if (!place) throw new Error("The card is not on screen");
  await page.touchscreen.tap(place.x + place.width - 4, place.y + 4);
  await expectHandleBeside(card);
  await blockHandle(page).tap();
  await expectBarOpen(page);
  await action(page, "Display as").tap();
  await expect(action(page, "Card")).toHaveAttribute("aria-pressed", "true");
  await action(page, "Mention").tap();
  await expect(card).toHaveCount(0);
  await expect(blockBar(page)).toBeVisible();
  await expect(action(page, "Display as")).toHaveCount(0);
  await action(page, "Undo").tap();
  await expect(card).toBeVisible();
});

test("the bar works on every selected block", async ({ page }) => {
  const editor = await openNote(page, [...note(), block("paragraph", "Honey")]);
  await selectLines(lines(editor).nth(1), lines(editor).nth(2));
  await expectHandleBeside(lines(editor).nth(1));
  await blockHandle(page).tap();
  await expectBarOpen(page);
  await action(page, "Move blocks up").tap();
  await expectOutline(editor, ["Bread", "Jam", "Tea", "Honey"]);
  await action(page, "Undo").tap();
  await expectOutline(editor, ["Tea", "Bread", "Jam", "Honey"]);
  await action(page, "Move blocks down").tap();
  await expectOutline(editor, ["Tea", "Honey", "Bread", "Jam"]);
  await action(page, "Delete blocks").tap();
  await expectOutline(editor, ["Tea", "Honey"]);
});

test("a tablet has the menu", async ({ page }) => {
  const editor = await openNote(page, note());
  await page.setViewportSize({ height: 1180, width: 820 });
  await page
    .getByRole("button", { exact: true, name: "Close assistant" })
    .tap();
  await expect(editor).toBeEditable();
  await lines(editor).nth(1).tap();
  await expectHandleBeside(lines(editor).nth(1));
  await blockHandle(page).tap();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(blockBar(page)).toHaveCount(0);
});
