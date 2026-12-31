import { tableRow } from "@acme/document/fixtures";
import type { Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  block,
  documentOf,
  openNote,
  saveBlocks,
} from "~/testing/browser/document-writer";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";
import {
  blockAction,
  blockBar,
  blockHandle,
  expectHandleBeside,
  lines,
  selectLines,
} from "~/testing/browser/writing";

async function boxOf(element: Locator) {
  const box = await element.boundingBox();
  if (!box) throw new Error("It is not on screen");
  return { ...box, bottom: box.y + box.height, right: box.x + box.width };
}

/** Whether a finger here would be on the handle. */
const isHandleAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x = 0, y = 0]) =>
      Boolean(
        document
          .elementFromPoint(x, y)
          ?.closest('button[aria-label="Block actions"]'),
      ),
    [x, y],
  );

test.use({ journalPagination: true });
test.beforeEach(({ isMobile }) => {
  test.skip(!isMobile, "The handle of a phone");
});

test("the handle stays in the margin, as tall as an item with the items inside it", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("bulletListItem", "a", {
      children: [
        block("bulletListItem", "b", {
          children: [block("bulletListItem", "c")],
        }),
        block("bulletListItem", "d", {
          children: [block("bulletListItem", "e")],
        }),
        block("bulletListItem", "f"),
      ],
    }),
  ]);
  const item = (text: string) => lines(editor).filter({ hasText: text });
  for (const [first, last] of [
    ["a", "f"],
    ["b", "c"],
    ["d", "e"],
    ["f", "f"],
  ] as const) {
    await item(first).tap();
    await expect
      .poll(async () => {
        const [grip, start, end] = await Promise.all(
          [blockHandle(page), item(first), item(last)].map(boxOf),
        );
        return Math.max(
          Math.abs((grip?.y ?? 0) - (start?.y ?? 0)),
          Math.abs((grip?.bottom ?? 0) - (end?.bottom ?? 0)),
        );
      }, first)
      // A line has some room above and below its text.
      .toBeLessThanOrEqual(3.5);
    const { width, x } = await boxOf(blockHandle(page));
    expect({ width, x }).toEqual({ width: 10, x: 5 });
  }
});

test("only the dots of a long block take a finger, and they stay on the screen", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", "A long line. ".repeat(400)),
  ]);
  const long = lines(editor).first();
  await long.tap({ position: { x: 40, y: 10 } });
  const handle = blockHandle(page);
  const dots = handle.locator("svg");
  const toolbar = page.getByRole("toolbar", { name: "Editor controls" });
  await expect(toolbar).toBeVisible();
  const height = page.viewportSize()?.height ?? 0;
  for (const part of [0, 0.3, 0.6, 1]) {
    await long.evaluate((line, part) => {
      const area = line.closest("[data-app-container]");
      if (!area) throw new Error("Nothing scrolls");
      const room = line.scrollHeight - area.clientHeight;
      area.scrollTop = part && room * part + 100;
    }, part);
    // On the screen, below the toolbar, and inside the handle.
    await expect
      .poll(async () => {
        const [grip, icon, bar] = await Promise.all(
          [handle, dots, toolbar].map(boxOf),
        );
        if (!grip || !icon || !bar) return false;
        return (
          icon.y >= Math.max(grip.y, bar.bottom) &&
          icon.bottom <= Math.min(grip.bottom, height)
        );
      })
      .toBe(true);
    const { height: size, x, y } = await boxOf(dots);
    const [center, middle] = [x + 9, y + size / 2];
    for (const off of [-20, 0, 20])
      expect(await isHandleAt(page, center, middle + off)).toBe(true);
    // The page scrolls with a finger that starts anywhere else.
    for (const off of [-60, 60]) {
      const at = middle + off;
      const grip = await boxOf(handle);
      if (at > grip.y && at < grip.bottom)
        expect(await isHandleAt(page, center, at)).toBe(false);
    }
  }
});

test("the dots of a nested item are wider for a finger, but leave all text and check boxes alone", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", "Above", {
      children: [block("checkListItem", "Inside")],
    }),
    block("paragraph", "Below"),
  ]);
  const [above, inside, below] = await lines(editor).all();
  if (!above || !inside || !below) throw new Error("Lines missing");
  await inside.tap();
  await expectHandleBeside(inside);
  const { height, x, y } = await boxOf(inside);
  const middle = y + height / 2;
  const { x: margin } = await boxOf(above);
  // From the edge of the screen to the check box, 44 px.
  for (const at of [1, margin + 1, 43])
    expect(await isHandleAt(page, at, middle)).toBe(true);
  expect(x).toBeGreaterThanOrEqual(44);
  const checkbox = editor.getByRole("checkbox");
  await checkbox.tap({ position: { x: 1, y: 6 } });
  await expect(checkbox).toBeChecked();

  // The lines around it begin further left. Their first letters take a tap.
  for (const line of [above, below]) {
    await inside.tap();
    await expectHandleBeside(inside);
    const near = await boxOf(line);
    const edge = line === above ? near.bottom - 4 : near.y + 4;
    expect(await isHandleAt(page, near.x + 1, edge)).toBe(false);
    await page.touchscreen.tap(near.x + 1, edge);
    await expect(blockAction(page, "Duplicate block")).toHaveCount(0);
    await expectHandleBeside(line);
  }
});

test("the handle is stronger while its actions are open", async ({ page }) => {
  const editor = await openNote(page, [block("paragraph", "Pack")]);
  await lines(editor).first().tap();
  const handle = blockHandle(page);
  await expect(handle).toBeVisible();
  const color = () =>
    handle.evaluate((grip) => getComputedStyle(grip).borderTopColor);
  const quiet = await color();
  await handle.tap();
  await expect(blockAction(page, "Duplicate block")).toBeVisible();
  await expect.poll(color).not.toBe(quiet);
  await handle.tap();
  await expect(blockAction(page, "Duplicate block")).toHaveCount(0);
  await expect.poll(color).toBe(quiet);
});

test("several selected blocks have one handle", async ({ page }) => {
  const editor = await openNote(page, [
    block("paragraph", "One"),
    block("paragraph", "Two", { children: [block("paragraph", "Inside")] }),
    block("paragraph", "Three"),
  ]);
  const [one, two, , three] = await lines(editor).all();
  if (!one || !two || !three) throw new Error("Lines missing");
  await two.tap();
  await expectHandleBeside(two);
  await selectLines(one, three);
  await expect
    .poll(async () => {
      const [grip, first, last] = await Promise.all(
        [blockHandle(page), one, three].map(boxOf),
      );
      return Math.max(
        Math.abs((grip?.y ?? 0) - (first?.y ?? 0)),
        Math.abs((grip?.bottom ?? 0) - (last?.bottom ?? 0)),
      );
    })
    .toBeLessThanOrEqual(3.5);
});

for (const place of ["page", "journal"])
  test(`the handle is level with the frame of its block and doesn't touch it on a ${place}`, async ({
    page,
  }) => {
    const blocks = [
      block("heading", "Heading", { props: { level: 2 } }),
      block("bulletListItem", "Outer", {
        children: [block("bulletListItem", "Inner")],
      }),
      block("table", {
        rows: [tableRow("Morning", "Evening"), tableRow("Water", "Read")],
        type: "tableContent",
      }),
      block("paragraph", "After"),
    ];
    let editor: Locator;
    if (place === "page") editor = await openNote(page, blocks);
    else {
      const home = `/w/${browserFixture.workspaces.paginationOwner}`;
      const day = "2412-03-02";
      // The days belong to the workspace that is open.
      await page.goto(`${home}/journal`);
      await saveBlocks(page, await documentOf(page, day), blocks);
      await page.goto(`${home}/journal/${day}`);
      editor = journalEditor(page, day);
      await expect(editor).toBeEditable();
    }
    const handle = blockHandle(page);
    const text = (name: string) => editor.getByText(name, { exact: true });
    for (const [name, beside, above, below] of [
      // The frame has the empty space around a heading and a table too.
      ["Heading", text("Heading"), 18, 4],
      ["Outer", text("Outer"), 4, 4],
      ["Inner", text("Inner"), 4, 4],
      // In the second row. The handle is beside the first.
      ["Water", editor.getByRole("table"), 12, 24],
    ] as const) {
      await text(name).tap();
      await expectHandleBeside(beside);
      await handle.tap();
      await expect(blockBar(page)).toBeVisible();
      // The page scrolls the block above the bar.
      await expect
        .poll(async () => {
          const frame = await editor
            .locator("[data-block-outline]")
            .evaluate((block) => {
              const { bottom, left, top } = block.getBoundingClientRect();
              const { outlineOffset, outlineWidth } = getComputedStyle(block);
              const out =
                Number.parseFloat(outlineWidth) +
                Number.parseFloat(outlineOffset);
              return { bottom, left: left - out, top };
            });
          const grip = await boxOf(handle);
          return {
            apart: frame.left - grip.right >= 3,
            level:
              grip.y >= frame.top &&
              grip.y - frame.top <= above &&
              grip.bottom <= frame.bottom &&
              frame.bottom - grip.bottom <= below,
            x: grip.x,
          };
        }, name)
        .toEqual({ apart: true, level: true, x: 5 });
      await page.keyboard.press("Escape");
      await expect(blockBar(page)).toHaveCount(0);
    }
  });
