import type { Locator } from "@playwright/test";
import {
  block,
  documentOf,
  openNote,
  savedIds,
  writeToDocument,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  blockHandle,
  caretLine,
  copied,
  expectHandleBeside,
  expectNoDropLine,
  expectOutline,
  expectSelected,
  lines,
  placeCaret,
  saveStatus,
  selectLines,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

const text = (content: string, children?: ReturnType<typeof block>[]) =>
  block("paragraph", content, { children });

/**
 * Hold the handle of a line with the mouse, as at the start of a drag.
 *
 * @param first Where the handle begins, if it is for several selected lines.
 */
async function holdHandle(line: Locator, first = line) {
  const page = line.page();
  // At its start, because the button to quote selected text can cover the rest.
  await line.hover({ position: { x: 4, y: 12 } });
  await expectHandleBeside(first);
  const grip = await blockHandle(page).boundingBox();
  if (!grip) throw new Error("Missing handle");
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
}

/** Drop what is held below this line. */
async function dropBelow(line: Locator) {
  const page = line.page();
  const box = await line.boundingBox();
  if (!box) throw new Error("Missing drop target");
  const [x, y] = [box.x + 40, box.y + box.height * 0.8];
  await page.mouse.move(x - 10, y - 10, { steps: 6 });
  await page.mouse.move(x, y, { steps: 3 });
  await page.mouse.up();
  await expectNoDropLine(page);
}

test("the selection stays with its line when it is indented", async ({
  page,
}) => {
  const editor = await openNote(page, [text("Parent"), text("abcdef")]);
  const line = lines(editor).last();
  await placeCaret(line, 5);
  for (let index = 0; index < 3; index++)
    await page.keyboard.press("Shift+ArrowLeft");
  await expectSelected(page, "cde");
  await page.keyboard.press("Tab");
  await expectOutline(editor, ["Parent", "  abcdef"]);
  await expectSelected(page, "cde");
  await page.keyboard.press("Shift+Tab");
  await expectOutline(editor, ["Parent", "abcdef"]);
  await expectSelected(page, "cde");
  await page.keyboard.press("Tab");
  await page.keyboard.type("!");
  await expectOutline(editor, ["Parent", "  ab!f"]);
});

test("a block can be selected, duplicated and checked with the keyboard", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("checkListItem", "Task", { children: [text("Detail")] }),
    text("Below"),
  ]);
  const ids = await savedIds(page);
  const checkbox = editor.getByRole("checkbox");
  await placeCaret(lines(editor).first());
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(checkbox).toBeChecked();
  // Escape selects the block. Enter goes back to its text.
  await page.keyboard.press("Escape");
  await expect.poll(() => copied(editor)).toContain("Task");
  await page.keyboard.press("Enter");
  await expect.poll(() => caretLine(editor)).toBe("Task");
  await expect(lines(editor)).toHaveCount(3);
  await page.keyboard.press("ControlOrMeta+d");
  await expect(checkbox).toHaveCount(2);
  await expect(checkbox.last()).toBeChecked();
  await expect(lines(editor)).toHaveText([
    "Task",
    "Detail",
    "Task",
    "Detail",
    "Below",
  ]);
  await expect.poll(async () => (await savedIds(page)).length).toBe(5);
  const now = await savedIds(page);
  expect(new Set(now).size).toBe(5);
  expect(now.filter((id) => ids.includes(id))).toEqual(ids);
});

test("text that is folded away is still copied", async ({ page }) => {
  const editor = await openNote(page, [
    block("toggleListItem", "Details", { children: [text("Hidden writing")] }),
    text("Below"),
  ]);
  await editor
    .getByRole("button", { exact: true, name: "Collapse content" })
    .click();
  await expect(editor.getByText("Hidden writing")).toBeHidden();
  await selectLines(lines(editor).first(), lines(editor).last());
  expect(await copied(editor)).toContain("Hidden writing");
  expect(await copied(editor, "text/html")).toContain("Hidden writing");
});

test.describe("with the mouse", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "Native mouse drag is a desktop interaction",
  );

  test("the handle takes every selected block, or only its own", async ({
    page,
  }) => {
    const editor = await openNote(page, [
      text("A", [text("Under A")]),
      text("B"),
      text("C"),
      text("D"),
    ]);
    const ids = await savedIds(page);
    const line = (content: string) =>
      editor.getByText(content, { exact: true });
    await selectLines(line("A"), line("B"));
    await holdHandle(line("B"), line("A"));
    await dropBelow(line("C"));
    const moved = ["C", "A", "  Under A", "B", "D"];
    await expectOutline(editor, moved);
    const [a, under, b, c, d] = ids;
    await expect.poll(() => savedIds(page)).toEqual([c, a, under, b, d]);
    await page.keyboard.press("ControlOrMeta+z");
    await expectOutline(editor, ["A", "  Under A", "B", "C", "D"]);

    // D is not in the selection, so it goes alone.
    await selectLines(line("A"), line("B"));
    await holdHandle(line("D"));
    await dropBelow(line("B"));
    await expectOutline(editor, ["A", "  Under A", "B", "D", "C"]);
  });

  test("blocks selected by their handle are indented together", async ({
    page,
  }) => {
    const editor = await openNote(page, [text("A"), text("B"), text("C")]);
    await selectLines(lines(editor).nth(1), lines(editor).nth(2));
    await lines(editor).nth(1).hover();
    await expectHandleBeside(lines(editor).nth(1));
    await blockHandle(page).click();
    // The menu can only hear a key once it has the focus.
    await expect(page.locator('[role="menu"]:focus-within')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.keyboard.press("Tab");
    await expectOutline(editor, ["A", "  B", "  C"]);
    await page.keyboard.press("Shift+Tab");
    await expectOutline(editor, ["A", "B", "C"]);
    expect(await copied(editor)).toBe("B\n\nC");
  });

  test("a drag moves its block, whatever others write meanwhile", {
    tag: "@computer",
  }, async ({ page }) => {
    const [moved, target, last] = [
      text("Moved", [text("Its child")]),
      text("Target"),
      text("Last"),
    ];
    const editor = await openNote(page, [moved, target, last]);
    const line = (content: string | RegExp) =>
      lines(editor).filter({ hasText: content });
    const documentId = await documentOf(page);
    await holdHandle(line("Moved"));
    const over = await line("Target").boundingBox();
    if (!over) throw new Error("Missing drop target");
    await page.mouse.move(over.x + 40, over.y + 4, { steps: 6 });
    await writeToDocument(page.request, documentId, () => [
      {
        afterId: null,
        block: text("Added above"),
        parentId: null,
        type: "insert",
      },
    ]);
    await expect(line("Added above")).toBeVisible();
    await writeToDocument(page.request, documentId, () => [
      {
        data: { content: "Changed target", type: "paragraph" },
        id: target.id,
        type: "update",
      },
    ]);
    await expect(line("Changed target")).toBeVisible();
    await dropBelow(line("Last"));
    const after = [
      "Added above",
      "Changed target",
      "Last",
      "Moved",
      "  Its child",
    ];
    await expectOutline(editor, after);
    await page.keyboard.press("ControlOrMeta+z");
    await expectOutline(editor, [
      "Added above",
      "Moved",
      "  Its child",
      "Changed target",
      "Last",
    ]);

    // A block that somebody else removed is gone, and the drop adds nothing.
    await holdHandle(line("Moved"));
    await page.mouse.move(over.x + 40, over.y + 60, { steps: 6 });
    await writeToDocument(page.request, documentId, () => [
      { id: moved.id, type: "remove" },
    ]);
    await expect(line("Moved")).toHaveCount(0);
    await dropBelow(line("Last"));
    await expectOutline(editor, ["Added above", "Changed target", "Last"]);
    await expect(saveStatus(page)).toContainText("Saved");
  });

  test("a click on the handle selects its block, and nothing else", async ({
    page,
  }) => {
    const editor = await openNote(page, [
      block("codeBlock", "code"),
      text("Below"),
    ]);
    const code = editor.locator("pre");
    await placeCaret(lines(editor).last());
    await code.hover();
    await expectHandleBeside(
      editor.getByRole("combobox", { name: "Code language" }),
    );
    await blockHandle(page).click();
    await page.keyboard.press("Escape");
    expect(await copied(editor)).toContain("code");
    expect(await copied(editor)).not.toContain("Below");
  });
});
