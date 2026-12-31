import type { Locator } from "@playwright/test";
import {
  block,
  documentOf,
  openNote,
  writeToDocument,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  blockHandle,
  copied,
  expectHandleBeside,
  expectNoDropLine,
  expectOutline,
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
