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
  settle,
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

test("Home right after a click in a code block keeps its place", async ({
  page,
}) => {
  const editor = await openNote(page, [
    text("Above"),
    block("codeBlock", "Code"),
  ]);
  const code = editor.locator("pre");
  // In the middle of the block, which is beside the short text.
  await code.click();
  await page.keyboard.press("Home");
  await settle(page);
  await page.keyboard.type("!");
  await expect(code).toHaveText("!Code");
});

for (const { from, how, result } of [
  { from: 5, how: "a click", result: ["Middle", "!Below"] },
  { from: 5, how: "Home", result: ["Middle", "!Below"] },
  { from: 0, how: "ArrowUp", result: ["!Middle", "Below"] },
])
  test(`the place of ${how} stays when others write before the browser reports it`, async ({
    page,
  }) => {
    const editor = await openNote(page, [
      text("Above"),
      text("Middle"),
      text("Below"),
    ]);
    const [above] = await savedIds(page);
    if (!above) throw new Error("The note has no blocks");
    const documentId = await documentOf(page);
    const below = lines(editor).last();
    await placeCaret(below, from);
    await page.evaluate(() =>
      window.addEventListener(
        "selectionchange",
        (event) => event.stopImmediatePropagation(),
        true,
      ),
    );
    if (how === "a click") await below.click({ position: { x: 1, y: 8 } });
    else await page.keyboard.press(how);
    await writeToDocument(page.request, documentId, () => [
      {
        data: { content: "Above, and longer now", type: "paragraph" },
        id: above,
        type: "update",
      },
    ]);
    await expect(lines(editor).first()).toHaveText("Above, and longer now");
    await page.keyboard.type("!");
    await expectOutline(editor, ["Above, and longer now", ...result]);
    await expect(saveStatus(page)).toContainText("Saved");
  });
