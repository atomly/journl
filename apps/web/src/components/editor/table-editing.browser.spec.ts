import { randomUUID } from "node:crypto";
import { tableRow } from "@acme/document/fixtures";
import type { Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  block,
  documentOf,
  openNote,
  savedBlocks,
  savedIds,
  writeToDocument,
} from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  insertTableOnNewPage,
  test,
} from "~/testing/browser/fixtures";
import {
  blockAction,
  blockHandle,
  closeBlockActions,
  expectBarOpen,
  expectHandleBeside,
  expectNoDropLine,
  expectOutline,
  expectSelectedCells,
  pageEditor,
  placeCaret,
  saveStatus,
  settle,
  tableScroller,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

const table = (...rows: ReturnType<typeof tableRow>[]) =>
  block("table", { rows, type: "tableContent" });

async function createTable(page: Page, projectName: string) {
  await page.goto(`${home}/journal`);
  if (projectName === "desktop-chromium") {
    // Resize/reorder in the expanded writing stage. The overflow/gutter case
    // below deliberately grows its own wide table and retains that coverage.
    await page
      .getByRole("button", { exact: true, name: "Close assistant" })
      .click();
  }
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  await insertTableOnNewPage(editor);
}

/** Wait until a handle is centered on its row or column. */
async function expectAcross(handle: Locator, part: Locator, axis: "x" | "y") {
  const size = axis === "x" ? "width" : "height";
  await expect
    .poll(async () => {
      const grip = await handle.boundingBox();
      const box = await part.boundingBox();
      return grip && box
        ? Math.abs(grip[axis] + grip[size] / 2 - box[axis] - box[size] / 2)
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(2);
}

test("table controls first appear at their table edge without a geometry transition", async ({
  page,
}, info) => {
  await createTable(page, info.project.name);
  const table = pageEditor(page).locator("table");
  await table.locator("tr").last().locator("td").last().hover();
  const controls = [
    page.getByRole("button", { exact: true, name: "Row actions" }),
    page.getByRole("button", { exact: true, name: "Column actions" }),
    page.getByRole("button", { exact: true, name: "Add row" }),
    page.getByRole("button", { exact: true, name: "Add column" }),
  ];
  for (const control of controls) {
    await expect(control).toBeVisible();
    const transition = await control.evaluate(
      (node) => getComputedStyle(node).transitionProperty,
    );
    expect(transition).not.toMatch(
      /\b(all|transform|translate|top|left|width|height)\b/,
    );
    const box = await control.boundingBox();
    const edge = await table.boundingBox();
    if (!box || !edge) throw new Error("Missing positioned table controls");
    // Even the first visible sample must be beside the table, never at (0, 0).
    expect(box.x).toBeGreaterThan(edge.x - 32);
    expect(box.y).toBeGreaterThan(edge.y - 32);
  }
});

test("Enter stays in a cell, and Tab in the last one adds a row", async ({
  page,
}) => {
  const editor = await openNote(page, [table(tableRow("A", "B"))]);
  const cells = editor.getByRole("cell");
  await placeCaret(cells.last().getByRole("paragraph"));
  await page.keyboard.press("Enter");
  // A cell holds text only, so a shortcut for a list stays text.
  await page.keyboard.type("- Second line");
  await page.keyboard.press("Tab");
  await page.keyboard.type("E");
  const written = ["A", /^B\s?- Second line$/, "E", ""];
  await expect(cells).toHaveText(written);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(cells).toHaveText(written);
});

test("a table gets rows and columns, and loses them", async ({
  isMobile,
  page,
}) => {
  const editor = await openNote(page, [
    table(tableRow("A", "B"), tableRow("C", "D")),
  ]);
  const grid = editor.getByRole("table");
  const rows = grid.getByRole("row");
  const cells = grid.getByRole("cell");
  const across = rows.first().getByRole("cell");
  const button = (name: string) =>
    page.getByRole("button", { exact: true, name });
  const [id] = await savedIds(page);

  // At the edges of the table.
  await cells.last().hover();
  await button("Add row").click();
  await expect(rows).toHaveCount(3);
  await across.last().click();
  await button("Add column").click();
  await expect(across).toHaveCount(3);
  await rows.nth(1).getByRole("cell").nth(1).hover();
  await expectAcross(button("Row actions"), rows.nth(1), "y");
  await button("Row actions").click();
  await expectSelectedCells(grid, 3);
  await blockAction(page, "Insert row below").click();
  await expect(rows).toHaveCount(4);
  await rows.nth(1).getByRole("cell").nth(1).click();
  await expectAcross(button("Column actions"), across.nth(1), "x");
  await button("Column actions").click();
  await expectSelectedCells(grid, 4);
  await blockAction(page, "Delete column").click();
  await expect(across).toHaveText(["A", ""]);
  await expect(editor).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(across).toHaveText(["A", "B", ""]);

  // With the handle of the whole table.
  for (const [axis, name] of [
    ["Rows", "Insert row below"],
    ["Columns", "Insert column right"],
  ] as const) {
    await cells.first().hover();
    await expectHandleBeside(grid);
    await blockHandle(page).click();
    // The bar of a phone has one list with everything for the table.
    if (isMobile) {
      await expectBarOpen(page);
      await blockAction(page, "Table").click();
    } else await blockAction(page, axis).hover();
    await blockAction(page, name).click();
    await closeBlockActions(page);
  }
  await expect(rows).toHaveCount(5);
  await expect(across).toHaveCount(4);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(rows).toHaveCount(5);
  await expect(across).toHaveCount(4);
  // It is still the same block, so links to the table work.
  expect(await savedIds(page)).toContain(id);
});

test("rows and columns can be dragged, made wider and added with the mouse", {
  tag: "@computer",
}, async ({ page }) => {
  const editor = await openNote(page, [
    table(
      tableRow("Row 1", "", ""),
      tableRow("Row 2", "", ""),
      tableRow("Row 3", "", ""),
    ),
  ]);
  // Room for a wider table. Otherwise Playwright scrolls it during a drag.
  await page
    .getByRole("button", { exact: true, name: "Close assistant" })
    .click();
  const rows = editor.getByRole("row");
  const across = rows.first().getByRole("cell");
  const first = across.first();
  const button = (name: string) =>
    page.getByRole("button", { exact: true, name });
  const widthOf = async (cell: Locator) =>
    Math.round((await cell.boundingBox())?.width ?? 0);

  await first.hover();
  await expectAcross(button("Row actions"), rows.first(), "y");
  await button("Row actions").dragTo(rows.last().getByRole("cell").first());
  await expect(rows).toHaveText(["Row 2", "Row 3", "Row 1"]);

  const cell = await first.boundingBox();
  if (!cell) throw new Error("Missing cell");
  const edge = cell.x + cell.width - 1;
  const middle = cell.y + cell.height / 2;
  await page.mouse.move(edge, middle);
  await page.mouse.down();
  await page.mouse.move(edge + 50, middle, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => widthOf(first)).toBeGreaterThan(cell.width + 20);
  const width = await widthOf(first);

  // A column takes its width along.
  await first.hover();
  await expectAcross(button("Column actions"), first, "x");
  await button("Column actions").dragTo(across.last());
  await expect(across).toHaveText(["", "", "Row 2"]);
  await expect.poll(() => widthOf(across.last())).toBe(width);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(across).toHaveText(["Row 2", "", ""]);

  // All the rows that one drag adds are one step.
  await rows.last().getByRole("cell").last().hover();
  await button("Add row").hover();
  const rail = await button("Add row").boundingBox();
  if (!rail) throw new Error("Missing button");
  const x = rail.x + rail.width / 2;
  await page.mouse.down();
  await page.mouse.move(x, rail.y + 90, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => rows.count()).toBeGreaterThan(3);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows).toHaveText(["Row 2", "Row 3", "Row 1"]);

  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(rows).toHaveText(["Row 2", "Row 3", "Row 1"]);
  await expect.poll(() => widthOf(first)).toBe(width);
});

test("scrolled table gutters resolve drops and extension gestures cancel cleanly", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Native mouse dragging is a desktop interaction",
  );
  await createTable(page, info.project.name);
  const editor = pageEditor(page);
  const table = editor.locator("table");
  const rows = table.locator("tr");
  const wrapper = await tableScroller(table);
  const hoverRightEdge = async () => {
    await wrapper.evaluate(async (el) => {
      el.scrollLeft = el.scrollWidth;
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    // Scroll hides handles. Move deliberately even when the new last cell's
    // center occupies the same screen position as the previous last cell.
    const cell = rows.last().locator("td").last();
    await cell.hover({ position: { x: 2, y: 2 } });
    await cell.hover();
  };
  for (let i = 0; i < 3; i++) {
    await rows.nth(i).locator("td").first().click();
    await page.keyboard.insertText(`Row ${i + 1}`);
  }
  for (let c = 3; c < 8; c++) {
    await hoverRightEdge();
    await page.getByRole("button", { exact: true, name: "Add column" }).click();
    await expect(rows.first().locator("td")).toHaveCount(c + 1);
  }
  await rows.last().locator("td").last().click();
  await wrapper.evaluate((el) => {
    el.scrollLeft = 0;
  });
  const columnRail = page.getByRole("button", {
    exact: true,
    name: "Add column",
  });
  await expect(columnRail).toBeHidden();
  await hoverRightEdge();
  await expect(columnRail).toBeVisible();
  await rows.first().locator("td").last().hover();
  const handle = page.getByRole("button", { exact: true, name: "Row actions" });
  await expectAcross(handle, rows.nth(0), "y");
  await expect
    .poll(async () => {
      const grip = await handle.boundingBox();
      const row = await rows.first().boundingBox();
      return grip && row
        ? Math.abs(grip.y + grip.height / 2 - row.y - row.height / 2)
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(2);
  const grip = await handle.boundingBox();
  const middle = await rows.nth(1).locator("td").last().boundingBox();
  const last = await rows.last().boundingBox();
  if (!grip || !middle || !last) throw new Error("Missing table drag geometry");
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    grip.x + grip.width / 2 + 8,
    grip.y + grip.height / 2 + 8,
    { steps: 4 },
  );
  await page.mouse.move(
    middle.x + middle.width / 2,
    middle.y + middle.height / 2,
    { steps: 8 },
  );
  await page.mouse.move(grip.x + grip.width / 2, last.y + last.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(rows.last()).toContainText("Row 1");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows.first()).toContainText("Row 1");
  const extend = async () => {
    await hoverRightEdge();
    const rail = page.getByRole("button", { exact: true, name: "Add row" });
    await rail.hover();
    const box = await rail.boundingBox();
    if (!box) throw new Error("Missing extension rail");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 85, { steps: 10 });
    await expect.poll(() => rows.count()).toBeGreaterThan(3);
  };
  await extend();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(rows).toHaveCount(3);
  await extend();
  await page.keyboard.press("ControlOrMeta+z");
  await page.mouse.up();
  await expect(rows).toHaveCount(3);
  await extend();
  const extendedCount = await rows.count();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect(table).toHaveCount(0);
  await page.mouse.up();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(table).toHaveCount(1);
  await hoverRightEdge();
  await page.getByRole("button", { exact: true, name: "Add row" }).click();
  await expect(rows).toHaveCount(extendedCount + 1);
});

test("merged cells and outer gutters keep the table extension rails reachable", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Cell range selection uses Shift-click",
  );
  await createTable(page, info.project.name);
  const table = pageEditor(page).locator("table");
  const rows = table.locator("tr");
  await rows.first().locator("td").first().click();
  await rows
    .last()
    .locator("td")
    .last()
    .click({ modifiers: ["Shift"] });
  await expectSelectedCells(table, 9);
  await page.getByRole("button", { exact: true, name: "More actions" }).click();
  await page.getByRole("menuitem", { exact: true, name: "Cells" }).hover();
  await page
    .getByRole("menuitem", { exact: true, name: "Merge cells" })
    .click();
  const merged = table.locator('td[colspan="3"][rowspan="3"]');
  await expect(merged).toHaveCount(1);
  await merged.hover();
  await expect(
    page.getByRole("button", { exact: true, name: "Add row" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { exact: true, name: "Add column" }),
  ).toBeVisible();
  await page.getByRole("button", { exact: true, name: "Add row" }).click();
  await expect(rows).toHaveCount(4);
  await merged.click();
  await expect(pageEditor(page)).toBeFocused();
  const box = await table.boundingBox();
  if (!box) throw new Error("Missing table geometry");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height + 8);
  await expect(
    page.getByRole("button", { exact: true, name: "Add row" }),
  ).toBeVisible();
  await page.mouse.move(box.x + box.width + 8, box.y + box.height / 2);
  await page.getByRole("button", { exact: true, name: "Add column" }).click();
  await expect(rows.last().locator("td")).toHaveCount(4);
  await expect(merged).toHaveCount(1);
});

test("table extension belongs to one pointer and trailing touch clicks never add twice", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "CDP trusted multi-touch input",
  );
  await createTable(page, info.project.name);
  const editor = pageEditor(page);
  const cells = editor.locator("tr").first().locator("td");
  const add = page.getByRole("button", { exact: true, name: "Add column" });
  for (let count = 3; count < 5; count++) {
    await editor.locator("td").last().hover();
    await add.click();
    await expect(cells).toHaveCount(count + 1);
  }
  await editor.locator("td").last().hover();
  await add.evaluate((element) =>
    element.dispatchEvent(
      new PointerEvent("click", {
        bubbles: true,
        detail: 0,
        pointerType: "touch",
      }),
    ),
  );
  await expect(cells).toHaveCount(5);
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 2,
  });
  // Column reveal and Floating UI reposition the rail after each insertion.
  await expect
    .poll(() =>
      add.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const target = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
        return target === element || element.contains(target);
      }),
    )
    .toBe(true);
  await add.hover();
  const box = await add.boundingBox();
  if (!box) throw new Error("Missing column rail");
  const first = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await session.send("Input.dispatchTouchEvent", {
    touchPoints: [first],
    type: "touchStart",
  });
  first.x += 120;
  await session.send("Input.dispatchTouchEvent", {
    touchPoints: [first],
    type: "touchMove",
  });
  await expect(cells).toHaveCount(6);
  const next = await add.boundingBox();
  if (!next) throw new Error("Missing captured rail");
  const second = {
    id: 2,
    x: next.x + next.width / 2,
    y: next.y + next.height / 2,
  };
  await session.send("Input.dispatchTouchEvent", {
    touchPoints: [first, second],
    type: "touchStart",
  });
  second.x += 40;
  await session.send("Input.dispatchTouchEvent", {
    touchPoints: [first, second],
    type: "touchMove",
  });
  await session.send("Input.dispatchTouchEvent", {
    touchPoints: [first],
    type: "touchEnd",
  });
  await expect(cells).toHaveCount(5);
  await session.send("Input.dispatchTouchEvent", {
    touchPoints: [],
    type: "touchEnd",
  });
  await expect(cells).toHaveCount(5);
  // A second contact cancels the extension; a fresh single-pointer drag works.
  await editor.locator("td").last().hover();
  const freshBox = await add.boundingBox();
  if (!freshBox) throw new Error("Missing rail after cancellation");
  const fresh = {
    id: 1,
    x: freshBox.x + freshBox.width / 2,
    y: freshBox.y + freshBox.height / 2,
  };
  await session.send("Input.dispatchTouchEvent", {
    touchPoints: [fresh],
    type: "touchStart",
  });
  fresh.x += 240;
  await session.send("Input.dispatchTouchEvent", {
    touchPoints: [fresh],
    type: "touchMove",
  });
  await expect(cells).toHaveCount(7);
  await session.send("Input.dispatchTouchEvent", {
    touchPoints: [],
    type: "touchEnd",
  });
  await expect(cells).toHaveCount(7);
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cells).toHaveCount(5);
});

test("dropping a row after its table was removed elsewhere copies nothing", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Native mouse dragging is a desktop interaction",
  );
  await createTable(page, info.project.name);
  const editor = pageEditor(page);
  const table = editor.locator("table");
  const rows = table.locator("tr");
  await rows.first().locator("td").first().click();
  await page.keyboard.insertText("Dragged row");
  await expect
    .poll(async () => JSON.stringify(await savedBlocks(page)))
    .toContain("Dragged row");
  await rows.first().locator("td").first().hover();
  const handle = page.getByRole("button", { exact: true, name: "Row actions" });
  await expectAcross(handle, rows.first(), "y");
  const grip = await handle.boundingBox();
  if (!grip) throw new Error("Missing row handle");
  const [x, y] = [grip.x + grip.width / 2, grip.y + grip.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 30, { steps: 6 });
  await writeToDocument(page.request, await documentOf(page), (blocks) => {
    const id = randomUUID();
    return [
      {
        afterId: null,
        block: { content: "Written elsewhere", id, type: "paragraph" },
        parentId: null,
        type: "insert",
      },
      ...blocks.map((block) => ({ id: block.id, type: "remove" as const })),
    ];
  });
  await expect(table).toHaveCount(0);
  await page.mouse.move(x + 80, y, { steps: 6 });
  await page.mouse.up();
  await settle(page);
  await expectOutline(editor, ["Written elsewhere"]);
  await expectNoDropLine(page);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, ["Written elsewhere"]);
});
