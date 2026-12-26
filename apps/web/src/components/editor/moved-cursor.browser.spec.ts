import {
  block,
  documentOf,
  openNote,
  savedIds,
  writeToDocument,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  expectOutline,
  lines,
  placeCaret,
  saveStatus,
  selectedText,
} from "~/testing/browser/writing";

const text = (content: string, children?: ReturnType<typeof block>[]) =>
  block("paragraph", content, { children });

test("the cursor stays in a block that moves while another device writes above it", async ({
  page,
}) => {
  const editor = await openNote(page, [
    text("Above"),
    text("Outer", [text("one"), text("two")]),
  ]);
  const [above] = await savedIds(page);
  if (!above) throw new Error("The note has no blocks");
  const documentId = await documentOf(page);
  await placeCaret(lines(editor).last(), 1);
  const written = writeToDocument(page.request, documentId, () => [
    {
      data: { content: "Above, and longer now", type: "paragraph" },
      id: above,
      type: "update",
    },
  ]);
  await page.keyboard.press("ControlOrMeta+Shift+ArrowUp");
  await page.keyboard.type("-");
  await written;
  await expect(lines(editor).first()).toHaveText("Above, and longer now");
  await page.keyboard.type("-");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("-");
  await expectOutline(editor, [
    "Above, and longer now",
    "Outer",
    "  one",
    "t---wo",
  ]);
  await expect(saveStatus(page)).toContainText("Saved");
});

test("text from a nested block to the next one stays selected while it moves", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "Shortcuts of a keyboard");
  const editor = await openNote(page, [
    text("One"),
    text("Two"),
    text("Outer", [text("Inner")]),
    text("Next"),
  ]);
  await placeCaret(lines(editor).nth(3), 2);
  await page.keyboard.press("Shift+ArrowDown");
  await expect.poll(() => selectedText(page)).toMatch(/^ner Ne/);
  const selected = await selectedText(page);
  for (const expected of [
    ["One", "Outer", "  Inner", "Next", "Two"],
    ["Outer", "  Inner", "Next", "One", "Two"],
  ]) {
    await page.keyboard.press("ControlOrMeta+Shift+ArrowUp");
    await expectOutline(editor, expected);
    expect(await selectedText(page)).toBe(selected);
  }
  await page.keyboard.press("ControlOrMeta+Shift+ArrowDown");
  await page.keyboard.press("Tab");
  await expectOutline(editor, ["One", "  Outer", "    Inner", "  Next", "Two"]);
  expect(await selectedText(page)).toBe(selected);
  await expect(saveStatus(page)).toContainText("Saved");
});
