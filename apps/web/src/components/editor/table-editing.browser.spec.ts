import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  documentOf,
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
  expectNoDropLine,
  expectOutline,
  expectSelectedCells,
  pageEditor,
  saveStatus,
  settle,
  tableScroller,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });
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

test("table edge rails and border menus add, select, delete and undo the intended axes", async ({
  page,
}, info) => {
  await createTable(page, info.project.name);
  const table = pageEditor(page).locator("table");
  const rows = table.locator("tr");
  await expect
    .poll(async () => (await savedBlocks(page)).map(({ type }) => type))
    .toContain("table");
  const id = (await savedBlocks(page)).find(({ type }) => type === "table")?.id;
  await rows.nth(2).locator("td").nth(2).hover();
  await page.getByRole("button", { exact: true, name: "Add row" }).click();
  await expect(rows).toHaveCount(4);
  await rows.last().locator("td").last().hover();
  await page.getByRole("button", { exact: true, name: "Add column" }).click();
  await expect(rows.first().locator("td")).toHaveCount(4);
  await rows.nth(1).locator("td").nth(1).hover();
  const rowHandle = page.getByRole("button", {
    exact: true,
    name: "Row actions",
  });
  await expectAcross(rowHandle, rows.nth(1), "y");
  await rowHandle.click();
  await expectSelectedCells(table, 4);
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Delete column" }),
  ).toBeHidden();
  await page
    .getByRole("menuitem", { exact: true, name: "Insert row below" })
    .click();
  await expect(rows).toHaveCount(5);
  await rows.nth(1).locator("td").nth(1).click();
  const columnHandle = page.getByRole("button", {
    exact: true,
    name: "Column actions",
  });
  await expectAcross(columnHandle, rows.first().locator("td").nth(1), "x");
  await columnHandle.click();
  await expectSelectedCells(table, 5);
  await page
    .getByRole("menuitem", { exact: true, name: "Delete column" })
    .click();
  await expect(rows.first().locator("td")).toHaveCount(3);
  await expect(pageEditor(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows.first().locator("td")).toHaveCount(4);
  await expect(rows).toHaveCount(5);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(rows).toHaveCount(5);
  // It is still the same block, so links to the table work.
  expect(await savedIds(page)).toContain(id);
});

test(
  "row dragging preserves cell contents and an extension drag undoes as one action",
  { tag: "@computer" },
  async ({ page }, info) => {
    await createTable(page, info.project.name);
    const table = pageEditor(page).locator("table");
    const rows = table.locator("tr");
    for (let i = 0; i < 3; i++) {
      await rows.nth(i).locator("td").first().click();
      await page.keyboard.insertText(`Row ${i + 1}`);
    }
    await rows.first().locator("td").first().hover();
    const handle = page.getByRole("button", {
      exact: true,
      name: "Row actions",
    });
    await expectAcross(handle, rows.nth(0), "y");
    await expect
      .poll(async () => {
        const grip = await handle.boundingBox();
        const cell = await rows.first().locator("td").first().boundingBox();
        return grip && cell
          ? Math.abs(grip.y + grip.height / 2 - cell.y - cell.height / 2)
          : Number.POSITIVE_INFINITY;
      })
      .toBeLessThan(2);
    await handle.dragTo(rows.last().locator("td").first());
    await expect(rows.last()).toContainText("Row 1");
    // Give the first column a distinct width before moving it.
    const first = rows.first().locator("td").first();
    const firstBox = await first.boundingBox();
    if (!firstBox) throw new Error("Missing first cell");
    await page.mouse.move(
      firstBox.x + firstBox.width - 1,
      firstBox.y + firstBox.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      firstBox.x + firstBox.width + 49,
      firstBox.y + firstBox.height / 2,
      { steps: 8 },
    );
    await page.mouse.up();
    await expect
      .poll(async () => (await first.boundingBox())?.width ?? 0)
      .toBeGreaterThan(firstBox.width + 20);
    const width = (await first.boundingBox())?.width ?? 0;
    await first.hover();
    const column = page.getByRole("button", {
      exact: true,
      name: "Column actions",
    });
    await expectAcross(column, rows.first().locator("td").nth(0), "x");
    await expect
      .poll(async () => {
        const grip = await column.boundingBox();
        const cell = await first.boundingBox();
        return grip && cell
          ? Math.abs(grip.x + grip.width / 2 - cell.x - cell.width / 2)
          : Number.POSITIVE_INFINITY;
      })
      .toBeLessThan(2);
    await column.dragTo(rows.first().locator("td").last());
    await expect(rows.last().locator("td").last()).toContainText("Row 1");
    await expect
      .poll(
        async () =>
          (await rows.first().locator("td").last().boundingBox())?.width ?? 0,
      )
      .toBeCloseTo(width, 0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(rows.last().locator("td").first()).toContainText("Row 1");
    await rows.last().locator("td").last().hover();
    const rail = page.getByRole("button", { exact: true, name: "Add row" });
    // Wait for Floating UI to position the rail before taking gesture coordinates.
    await rail.hover();
    const box = await rail.boundingBox();
    if (!box) throw new Error("Missing table extension rail");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 90, { steps: 12 });
    await page.mouse.up();
    await expect.poll(() => rows.count()).toBeGreaterThan(3);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(rows).toHaveCount(3);
    await expect(rows.last()).toContainText("Row 1");
  },
);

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
