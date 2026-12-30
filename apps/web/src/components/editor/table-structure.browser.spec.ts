import {
  block,
  createNote,
  mention,
  openNote,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  lines,
  placeCaret,
  saveStatus,
  settle,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

type Cell = { content: unknown; props?: object; type: "tableCell" };
const cell = (content: unknown, props?: object): Cell => ({
  content,
  ...(props ? { props } : {}),
  type: "tableCell",
});
const table = (...rows: Cell[][]) =>
  block("table", {
    rows: rows.map((cells) => ({ cells })),
    type: "tableContent",
  });

test("Enter stays in a cell, and Tab in the last one adds a row", async ({
  page,
}) => {
  const editor = await openNote(page, [table([cell("A"), cell("B")])]);
  const rows = editor.locator("tr");
  const cells = editor.locator("td");
  await placeCaret(cells.last().locator("p"));
  await page.keyboard.press("Enter");
  // A cell holds text only, so a shortcut for a list stays text.
  await page.keyboard.type("- Second line");
  await expect(rows).toHaveCount(1);
  await expect
    .poll(async () => (await cells.last().innerText()).trim())
    .toMatch(/^B\s- Second line$/);
  await page.keyboard.press("Tab");
  await page.keyboard.type("C");
  await expect(rows).toHaveCount(2);
  await expect(cells).toHaveText(["A", /^B\s?- Second line$/, "C", ""]);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await settle(page);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("|");
  await expect(cells.first()).toHaveText("|A");
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(cells).toHaveText(["|A", /^B\s?- Second line$/, "C", ""]);
});

test("each table action is undone on its own, however fast they follow", async ({
  page,
  isMobile,
}) => {
  const editor = await openNote(page, [
    table([cell("A"), cell("B")], [cell("C"), cell("D")]),
  ]);
  const rows = editor.locator("tr");
  const columns = rows.first().locator("td");
  const last = editor.getByText("D", { exact: true });
  const reach = async () => {
    if (isMobile) await last.tap();
    else await last.hover();
  };
  await reach();
  // Nothing is checked in between: undo joins what follows within half a second.
  await page.getByRole("button", { exact: true, name: "Add row" }).click();
  await page.getByRole("button", { exact: true, name: "Add column" }).click();
  await expect(rows).toHaveCount(3);
  await expect(columns).toHaveCount(3);
  const undo = async () => {
    if (isMobile)
      await page.getByRole("button", { exact: true, name: "Undo" }).click();
    else await page.keyboard.press("ControlOrMeta+z");
  };
  await undo();
  await expect(columns).toHaveCount(2);
  await expect(rows).toHaveCount(3);
  await undo();
  await expect(rows).toHaveCount(2);
  await expect(editor.locator("td")).toHaveText(["A", "B", "C", "D"]);
});

test("a table can't be made smaller than what is written in it", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Dragging an edge with the mouse",
  );
  const { documentId } = await createNote(page, "Mentioned");
  const editor = await openNote(page, [
    table(
      [cell("A"), cell("")],
      [cell(""), cell("")],
      // A mention counts as writing.
      [cell([mention({ documentId })]), cell("")],
      [cell(""), cell("")],
      [cell(""), cell("")],
    ),
    block("paragraph", "Below"),
  ]);
  const rows = editor.locator("tr");
  await expect(rows).toHaveCount(5);
  await rows.last().locator("td").last().hover();
  const rail = page.getByRole("button", { exact: true, name: "Add row" });
  await rail.hover();
  const box = await rail.boundingBox();
  const top = await rows.first().boundingBox();
  if (!box || !top) throw new Error("Missing table edge");
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, top.y, { steps: 12 });
  await expect(rows).toHaveCount(3);
  await page.mouse.up();
  await expect(rows).toHaveCount(3);
  await expect(editor.locator("a")).toHaveText("Mentioned");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows).toHaveCount(5);
});

test("rows and columns move past merged cells, but never through them", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Native mouse dragging is a desktop interaction",
  );
  const editor = await openNote(page, [
    table(
      [cell("A"), cell("B"), cell("C")],
      [cell("D"), cell("Merged", { colspan: 2, rowspan: 2 })],
      [cell("G")],
    ),
    block("paragraph", "Below"),
  ]);
  const cells = editor.locator("td");
  const rows = editor.locator("tr");
  const before = ["A", "B", "C", "D", "Merged", "G"];
  await expect(cells).toHaveText(before);
  for (const [axis, move] of [
    ["Rows", "Move row down"],
    ["Columns", "Move column right"],
  ] as const) {
    await cells.first().click();
    await cells.first().hover();
    await page
      .getByRole("button", { exact: true, name: "Block actions" })
      .click();
    await page.getByRole("menuitem", { exact: true, name: axis }).hover();
    await expect(
      page.getByRole("menuitem", { exact: true, name: move }),
    ).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
  const drag = async (name: string, to: typeof cells) => {
    await cells.first().hover();
    const handle = page.getByRole("button", { exact: true, name });
    await handle.hover();
    await handle.dragTo(to);
    await settle(page);
  };
  // Between the two rows of the merged cell there is no place for a row.
  await drag("Row actions", rows.nth(1).locator("td").first());
  await expect(cells).toHaveText(before);
  await drag("Row actions", rows.last().locator("td").first());
  await expect(cells).toHaveText(["D", "Merged", "G", "A", "B", "C"]);
  await expect(editor.locator('td[colspan="2"][rowspan="2"]')).toHaveText(
    "Merged",
  );
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cells).toHaveText(before);
  await expect(lines(editor).last()).toHaveText("Below");
});

test("a column gets wider with the mouse, and stays so", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "A phone has no mouse");
  const editor = await openNote(page, [table([cell("A"), cell("B")])]);
  const first = editor.locator("td").first();
  const width = async () => Math.round((await first.boundingBox())?.width ?? 0);
  const before = await width();
  const box = await first.boundingBox();
  if (!box) throw new Error("Missing cell");
  const [edge, y] = [box.x + box.width - 2, box.y + box.height / 2];
  await page.mouse.move(edge - 20, y);
  await page.mouse.move(edge, y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(edge + 30, y, { steps: 5 });
  await page.mouse.move(edge + 80, y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(width).toBe(before + 80);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect.poll(width).toBe(before + 80);
});
