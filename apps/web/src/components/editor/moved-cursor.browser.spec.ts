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

for (const [where, type] of [
  ["a line", "paragraph"],
  ["a code block", "codeBlock"],
] as const)
  test(`a click in ${where} brings the cursor when the browser reports it late`, async ({
    isMobile,
    page,
  }) => {
    const editor = await openNote(page, [
      text("First"),
      text("Second"),
      block(type, "Third"),
    ]);
    await placeCaret(lines(editor).first(), 3);
    await page.getByPlaceholder("New page").focus();
    // WebKit can take longer than the editor waits before it writes its own
    // cursor into the page, which is 20 ms after it gets the focus.
    await page.evaluate(() => {
      const hold = (event: Event) => event.stopImmediatePropagation();
      window.addEventListener("selectionchange", hold, true);
      document.addEventListener(
        "focusin",
        () =>
          setTimeout(() => {
            window.removeEventListener("selectionchange", hold, true);
            document.dispatchEvent(new Event("selectionchange"));
            document.body.dataset.cursorReported = "";
          }, 60),
        { once: true },
      );
    });
    // In the middle of the block, which is beside the short text.
    const last = lines(editor).last();
    await (isMobile ? last.tap() : last.click());
    await expect(page.locator("body[data-cursor-reported]")).toBeAttached();
    await page.keyboard.type("!");
    await expectOutline(editor, ["First", "Second", "Third!"]);
    await expect(saveStatus(page)).toContainText("Saved");
  });

test("Home right after a click in a code block keeps its place", async ({
  page,
}) => {
  const editor = await openNote(page, [block("codeBlock", "Code")]);
  const code = editor.locator("pre");
  // In the middle of the block, which is beside the short text.
  await code.click();
  await page.keyboard.press("Home");
  await settle(page);
  await page.keyboard.type("!");
  await expect(code).toHaveText("!Code");
});

for (const how of ["a click", "Home"] as const)
  test(`the place of ${how} stays when others write before the browser reports it`, async ({
    page,
  }) => {
    const editor = await openNote(page, [text("Above"), text("Below")]);
    const [above] = await savedIds(page);
    if (!above) throw new Error("The note has no blocks");
    const documentId = await documentOf(page);
    const below = lines(editor).last();
    await placeCaret(below);
    await page.evaluate(() =>
      window.addEventListener(
        "selectionchange",
        (event) => event.stopImmediatePropagation(),
        true,
      ),
    );
    if (how === "Home") await page.keyboard.press("Home");
    else await below.click({ position: { x: 1, y: 8 } });
    await writeToDocument(page.request, documentId, () => [
      {
        data: { content: "Above, and longer now", type: "paragraph" },
        id: above,
        type: "update",
      },
    ]);
    await expect(lines(editor).first()).toHaveText("Above, and longer now");
    await page.keyboard.type("!");
    await expectOutline(editor, ["Above, and longer now", "!Below"]);
    await expect(saveStatus(page)).toContainText("Saved");
  });
