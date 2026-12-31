import { block, openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { placeCaret, saveStatus, settle } from "~/testing/browser/writing";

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
