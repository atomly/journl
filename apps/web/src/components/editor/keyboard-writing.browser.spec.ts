import type { Locator } from "@playwright/test";
import { block, openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  copied,
  cut,
  expectOutline,
  expectSelected,
  lines,
  paste,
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

test("an input method keeps Enter and Tab until its word is finished", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Only Chromium can compose in a test");
  const editor = await openNote(page, [text("Above"), text("")]);
  await placeCaret(lines(editor).last());
  const keyboard = await page.context().newCDPSession(page);
  const compose = (word: string) =>
    keyboard.send("Input.imeSetComposition", {
      selectionEnd: word.length,
      selectionStart: word.length,
      text: word,
    });
  await compose("に");
  await compose("にほ");
  await expectOutline(editor, ["Above", "にほ"]);
  // Keys for the input method reach the page too, with 229 as their code.
  for (const key of ["Tab", "Enter"])
    await keyboard.send("Input.dispatchKeyEvent", {
      code: key,
      key,
      type: "rawKeyDown",
      windowsVirtualKeyCode: 229,
    });
  await settle(page);
  await expectOutline(editor, ["Above", "にほ"]);
  await keyboard.send("Input.insertText", { text: "日本" });
  await expectOutline(editor, ["Above", "日本"]);
  await page.keyboard.press("Enter");
  await expectOutline(editor, ["Above", "日本", ""]);
});

test("text from a nested block to one after its parent can be cut, pasted and undone", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("bulletListItem", "Pack", {
      children: [
        block("bulletListItem", "Tent"),
        block("bulletListItem", "Stove"),
      ],
    }),
    text("Leave at eight"),
    text(""),
  ]);
  const before = ["• Pack", "  • Tent", "  • Stove", "Leave at eight", ""];
  await expectOutline(editor, before);
  const line = (words: string) => lines(editor).filter({ hasText: words });
  await selectLines(line("Tent"), line("Leave at eight"));
  // The same as for blocks on one level.
  const plain = "- Tent\n- Stove\n\nLeave at eight";
  expect(await copied(editor)).toBe(plain);

  const content = await cut(editor);
  expect(content["text/plain"]).toBe(plain);
  await expectOutline(editor, ["• Pack", "  • ", ""]);
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, before);

  await placeCaret(lines(editor).last(), 0);
  await paste(editor, content);
  const pasted = ["• Tent", "• Stove", "Leave at eight"];
  await expectOutline(editor, [...before.slice(0, -1), ...pasted]);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, [...before.slice(0, -1), ...pasted]);
});

test("a copied word joins the line where it is pasted, also from a nested block", async ({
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
  /** With the keys of the browser, and what it keeps on the clipboard. */
  const copy = async (from: Locator, start: number, length: number) => {
    await placeCaret(from, start);
    for (let index = 0; index < length; index++)
      await page.keyboard.press("Shift+ArrowRight");
    await settle(page);
    await page.keyboard.press("ControlOrMeta+c");
  };
  await copy(line("Buy"), 4, 6);
  await expectSelected(page, "fresh");
  await placeCaret(line("Red"), 4);
  await page.keyboard.press("ControlOrMeta+v");
  await expect(line("Red")).toHaveText("Red fresh apples");

  await copy(line("Warm"), 0, 5);
  await placeCaret(line("Red"), 4);
  await page.keyboard.press("ControlOrMeta+v");
  await expect(line("Red")).toHaveText("Red Warm fresh apples");
  await placeCaret(lines(editor).last(), 0);
  await page.keyboard.press("ControlOrMeta+v");
  await expectOutline(editor, [
    "Buy fresh bread",
    "• Pack",
    "  • Warm socks",
    "• Red Warm fresh apples",
    "Warm ",
  ]);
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
