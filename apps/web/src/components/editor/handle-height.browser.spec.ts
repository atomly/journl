import { tableRow } from "@acme/document/fixtures";
import type { Locator } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  block,
  documentOf,
  openNote,
  saveBlocks,
  savedBlocks,
  writeToDocument,
} from "~/testing/browser/document-writer";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";
import {
  addBlockButton,
  blockHandle,
  dropLines,
  expectOutline,
  lines,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });
test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "For a finger, the handle is beside the first line only");
});

async function boxOf(element: Locator) {
  const box = await element.boundingBox();
  if (!box) throw new Error("It is not on screen");
  return { ...box, bottom: box.y + box.height, right: box.x + box.width };
}

/** Wait until the handle is as tall as this, from one line or box to another. */
async function expectHandleAlong(first: Locator, last = first, room = 3) {
  const handle = blockHandle(first.page());
  await expect
    .poll(async () => {
      const [grip, start, end] = await Promise.all(
        [handle, first, last].map(boxOf),
      );
      return Math.max(
        Math.abs((grip?.y ?? 0) - (start?.y ?? 0)),
        Math.abs((grip?.bottom ?? 0) - (end?.bottom ?? 0)),
      );
    })
    // A line has some room above and below its text.
    .toBeLessThanOrEqual(room + 0.5);
}

test("the handle is as tall as a list item with the items inside it", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("bulletListItem", "Food", {
      children: [
        block("bulletListItem", "Breakfast", {
          children: [block("bulletListItem", "Oats")],
        }),
      ],
    }),
    block("bulletListItem", "Clothes"),
  ]);
  const [food, breakfast, oats, clothes] = await lines(editor).all();
  if (!food || !breakfast || !oats || !clothes)
    throw new Error("Lines missing");
  await food.hover();
  await expectHandleAlong(food, oats);
  await breakfast.hover();
  await expectHandleAlong(breakfast, oats);
  await food.hover();
  await expectHandleAlong(food, oats);
  const [whole, dots] = [
    await boxOf(blockHandle(page)),
    await boxOf(blockHandle(page).locator("svg")),
  ];
  expect(dots.y + dots.height / 2).toBeCloseTo(whole.y + whole.height / 2, 0);
  await clothes.hover();
  await expectHandleAlong(clothes);
  // It stands beside its own text, also when that is further in.
  await oats.hover();
  await expectHandleAlong(oats);
  const [grip, text] = [await boxOf(blockHandle(page)), await boxOf(oats)];
  expect(text.x - grip.right).toBeCloseTo(6, 0);
});

test("the handle is as tall as a table, a callout and a code block", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("table", {
      rows: [tableRow("Morning", "Evening"), tableRow("Water", "Read")],
      type: "tableContent",
    }),
    block("callout", "Mind the step", {
      children: [block("paragraph", "There is no signal at the lake.")],
    }),
    block("codeBlock", "const nights = 3;\nconst people = 4;"),
  ]);
  const table = editor.getByRole("table");
  await table.getByText("Water").hover();
  await expectHandleAlong(table, table, 1);

  const text = editor.getByText("Mind the step");
  // Its box goes around the text and what is inside.
  const callout = text.locator("..");
  await text.hover();
  await expectHandleAlong(callout, callout, 1);
  const inside = editor.getByText("There is no signal at the lake.");
  await inside.hover();
  await expectHandleAlong(inside);
  const box = await boxOf(callout);
  const [add, grip] = [
    await boxOf(addBlockButton(page)),
    await boxOf(blockHandle(page)),
  ];
  expect(add.x).toBeGreaterThan(box.x);
  expect(grip.x).toBeGreaterThanOrEqual(add.right);
  expect((await boxOf(inside)).x).toBeGreaterThan(grip.right);

  const code = editor.locator("pre").locator("..");
  await editor.locator("pre").hover();
  await expectHandleAlong(code, code, 1);
});

for (const place of ["page", "journal"] as const)
  test(`the dots stay in the middle of the handle after a ${place} has scrolled`, async ({
    page,
  }) => {
    const blocks = [
      ...Array.from({ length: 20 }, (_, i) => block("paragraph", `Line ${i}`)),
      block("paragraph", "One line"),
      block("bulletListItem", "A long item. ".repeat(25)),
      block("table", {
        rows: [
          tableRow("Morning", "Evening"),
          tableRow("Water", "Read"),
          tableRow("Bread", "Sleep"),
        ],
        type: "tableContent",
      }),
      ...Array.from({ length: 20 }, () => block("paragraph", "After")),
    ];
    let editor: Locator;
    if (place === "page") editor = await openNote(page, blocks);
    else {
      const home = `/w/${browserFixture.workspaces.paginationOwner}`;
      const day = "2412-03-01";
      // The days belong to the workspace that is open.
      await page.goto(`${home}/journal`);
      await saveBlocks(page, await documentOf(page, day), blocks);
      await page.goto(`${home}/journal/${day}`);
      editor = journalEditor(page, day);
      await expect(editor).toBeEditable();
    }
    const handle = blockHandle(page);
    const table = editor.getByRole("table");
    await lines(editor).first().hover();
    for (const [target, whole] of [
      [editor.getByText("One line")],
      [editor.getByText("A long item.")],
      [table.getByText("Water"), table],
    ] as const) {
      // With the wheel: the journal takes a script's scroll back.
      let before: number | undefined;
      await expect
        .poll(async () => {
          const { bottom } = await boxOf(target);
          const still = bottom === before;
          before = bottom;
          if (bottom >= 550) await page.mouse.wheel(0, 100);
          return still && bottom < 550;
        })
        .toBe(true);
      // `hover` can scroll the page again, and part of the block off the screen.
      const { x, y } = await boxOf(target);
      await page.mouse.move(x + 6, y + 6);
      // A paragraph of the journal has 10 px of room below its text.
      await expectHandleAlong(whole ?? target, undefined, 10);
      const [grip, dots] = [
        await boxOf(handle),
        await boxOf(handle.locator("svg")),
      ];
      expect(
        Math.abs(dots.y + dots.height / 2 - grip.y - grip.height / 2),
      ).toBeLessThanOrEqual(1);
    }
    const scrolled = await editor.evaluate(
      (note) => note.closest("[data-app-container]")?.scrollTop,
    );
    expect(scrolled).toBeGreaterThan(100);
  });

test("the middle of a long block drags it and opens its menu", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", "A long line. ".repeat(400)),
    block("paragraph", "Below"),
  ]);
  const long = lines(editor).first();
  const handle = blockHandle(page);
  await long.hover({ position: { x: 40, y: 10 } });
  await expectHandleAlong(long);
  // Its start is no longer on the screen.
  await page.mouse.wheel(0, 500);
  await expect.poll(async () => (await boxOf(long)).y).toBeLessThan(0);
  const view = page.viewportSize();
  if (!view) throw new Error("No window");
  const { x, width } = await boxOf(handle);
  const [middle, y] = [x + width / 2, view.height / 2];
  // Its dots are in the middle of it, or as close as the screen allows.
  await page.mouse.move(middle, y);
  await expect(handle.locator("svg")).toBeInViewport({ ratio: 1 });
  await page.mouse.click(middle, y);
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  // The menu opens beside the mouse.
  await expect
    .poll(async () => {
      const { bottom, y: top } = await boxOf(menu);
      return Math.max(top - y, y - bottom, 0);
    })
    .toBeLessThan(40);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await page.mouse.move(middle, y);
  await page.mouse.down();
  const below = lines(editor).last();
  await page.mouse.move(middle + 10, y + 10, { steps: 4 });
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  // The page scrolls while the mouse rests near its edge.
  await page.mouse.move(middle + 40, view.height - 8, { steps: 4 });
  await expect(below).toBeInViewport({ ratio: 1 });
  // It goes on for as long as there is something below.
  await expect
    .poll(async () => {
      const end = await boxOf(below);
      await page.mouse.move(end.x + 40, end.bottom - 3);
      return (await dropLines(page)).length;
    })
    .toBe(1);
  await page.mouse.up();
  await expect(lines(editor).first()).toHaveText("Below");
});

test("the handle grows with its block", async ({ page }) => {
  const editor = await openNote(page, [
    block("bulletListItem", "Food", {
      children: [block("bulletListItem", "Bread")],
    }),
    block("paragraph", "After"),
  ]);
  const food = lines(editor).first();
  await food.hover();
  await expectHandleAlong(food, editor.getByText("Bread"));
  const [saved] = await savedBlocks(page);
  // Somebody else adds an item inside it.
  await writeToDocument(page.request, await documentOf(page), () => [
    {
      afterId: saved?.children?.at(-1)?.id ?? null,
      block: block("bulletListItem", "Cheese"),
      parentId: saved?.id ?? null,
      type: "insert",
    },
  ]);
  await expectOutline(editor, ["• Food", "  • Bread", "  • Cheese", "After"]);
  await expectHandleAlong(food, editor.getByText("Cheese"));
});
