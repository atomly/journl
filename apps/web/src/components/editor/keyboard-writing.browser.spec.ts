import { block, openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  expectOutline,
  expectSelected,
  lines,
  placeCaret,
  saveStatus,
  selectLines,
  settle,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

const text = (content: string, children?: ReturnType<typeof block>[]) =>
  block("paragraph", content, { children });

test("Markdown shortcuts make blocks while typing", async ({ page }) => {
  const editor = await openNote(page, []);
  await editor.click();
  await editor.pressSequentially("[x] Completed");
  const checkboxes = editor.getByRole("checkbox", {
    name: "Checklist item complete",
  });
  await expect(checkboxes).toBeChecked();
  await page.keyboard.press("Enter");
  // The next item is still to do. Enter on an empty one ends the list.
  await expect(checkboxes).toHaveCount(2);
  await expect(checkboxes.last()).not.toBeChecked();
  await page.keyboard.press("Enter");
  await expect(checkboxes).toHaveCount(1);
  await editor.pressSequentially("### Title");
  await expect(editor.getByRole("heading", { level: 3 })).toHaveText("Title");
  await page.keyboard.press("Enter");
  await editor.pressSequentially("**bold** words");
  await expect(editor.locator("strong")).toHaveText("bold");
  await page.keyboard.press("Enter");
  await editor.pressSequentially("- One");
  await page.keyboard.press("Enter");
  await editor.pressSequentially("Two");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await editor.pressSequentially("1. First");
  await page.keyboard.press("Enter");
  await editor.pressSequentially("Second");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await editor.pressSequentially("---");
  await expect(editor.getByRole("separator")).toHaveCount(1);
  await editor.pressSequentially("After the line");
  const written = [
    "Completed",
    "Title",
    "bold words",
    "• One",
    "• Two",
    "1. First",
    "2. Second",
    "After the line",
  ];
  await expectOutline(editor, written);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, written);
  await expect(checkboxes).toBeChecked();
  await expect(editor.getByRole("separator")).toHaveCount(1);
});

test("a word joins the line where it is pasted, and lines on two levels can be cut and pasted", async ({
  page,
}) => {
  const editor = await openNote(page, [
    text("Buy fresh bread"),
    block("bulletListItem", "Pack", {
      children: [block("bulletListItem", "Warm socks")],
    }),
    block("bulletListItem", "Red apples"),
    text(""),
  ]);
  const line = (words: string) => lines(editor).filter({ hasText: words });

  // With the keys of the browser, and what it keeps on the clipboard.
  await placeCaret(line("Buy"), 4);
  for (const _ of "fresh ") await page.keyboard.press("Shift+ArrowRight");
  await expectSelected(page, "fresh");
  await page.keyboard.press("ControlOrMeta+c");
  await placeCaret(line("Red"), 4);
  await page.keyboard.press("ControlOrMeta+v");
  const before = [
    "Buy fresh bread",
    "• Pack",
    "  • Warm socks",
    "• Red fresh apples",
  ];
  await expectOutline(editor, [...before, ""]);

  await selectLines(line("Warm"), line("Red"));
  await page.keyboard.press("ControlOrMeta+x");
  await expectOutline(editor, ["Buy fresh bread", "• Pack", "  • ", ""]);
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, [...before, ""]);
  await placeCaret(lines(editor).last(), 0);
  await page.keyboard.press("ControlOrMeta+v");
  const pasted = [...before, "• Warm socks", "• Red fresh apples"];
  await expectOutline(editor, pasted);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, pasted);
});

for (const [button, after] of [
  [false, ""],
  [true, " while a button has the focus"],
] as const)
  test(`selected text in a nested block can be dragged to another line${after}`, async ({
    page,
  }, info) => {
    test.skip(
      info.project.name !== "desktop-chromium",
      "Native mouse drag is a desktop interaction",
    );
    const editor = await openNote(page, [
      block("bulletListItem", "Pack", {
        children: [block("bulletListItem", "Warm socks")],
      }),
      text("Buy bread"),
    ]);
    const line = (words: string) => lines(editor).filter({ hasText: words });
    // Not with a double click: the press that starts the drag would be the third.
    await placeCaret(line("Warm"), 0);
    for (const _ of "Warm") await page.keyboard.press("Shift+ArrowRight");
    await settle(page);
    await expectSelected(page, "Warm");
    if (button) {
      await page
        .locator('[data-slot="sidebar"]')
        .getByRole("button")
        .first()
        .focus();
      await expect(editor).not.toBeFocused();
      await expectSelected(page, "Warm");
    }
    const { from, to } = await editor.evaluate((element) => {
      const selected = getSelection()?.getRangeAt(0).getBoundingClientRect();
      const target = [...element.querySelectorAll("p")]
        .find((node) => node.textContent === "Buy bread")
        ?.getBoundingClientRect();
      if (!selected || !target) throw new Error("Nothing to drag");
      const middle = (rect: DOMRect) => rect.y + rect.height / 2;
      return {
        from: { x: selected.x + selected.width / 2, y: middle(selected) },
        to: { x: target.x + 1, y: middle(target) },
      };
    });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x + 20, to.y, { steps: 8 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await expect(line("Buy")).toHaveText("WarmBuy bread");
    await page.keyboard.press("ControlOrMeta+z");
    await expectOutline(editor, ["• Pack", "  • Warm socks", "Buy bread"]);
  });
