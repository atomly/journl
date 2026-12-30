import type { Locator } from "@playwright/test";
import {
  block,
  openNote,
  savedBlocks,
  savedIds,
} from "~/testing/browser/document-writer";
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

test("a shortcut can be taken back, or replaced by another one", async ({
  page,
}) => {
  const editor = await openNote(page, []);
  await editor.click();
  const line = lines(editor).first();
  // Each shortcut works in the empty block that the one before it made.
  await editor.pressSequentially("## ");
  await expect(editor.getByRole("heading", { level: 2 })).toHaveCount(1);
  await editor.pressSequentially("- ");
  await expectOutline(editor, ["• "]);
  await editor.pressSequentially("1. ");
  await expectOutline(editor, ["1. "]);
  await editor.pressSequentially("> ");
  await expect(editor.locator("blockquote")).toHaveCount(1);
  await editor.pressSequentially("# ");
  await expect(editor.getByRole("heading", { level: 1 })).toHaveCount(1);
  // Backspace gives back what was typed.
  await page.keyboard.press("Backspace");
  await expect(editor.getByRole("heading")).toHaveCount(0);
  await expect.poll(() => line.textContent()).toBe("# ");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  // A list marker disappears as a whole.
  await editor.pressSequentially("- ");
  await expectOutline(editor, ["• "]);
  await page.keyboard.press("Backspace");
  await expectOutline(editor, [""]);
  await editor.pressSequentially("1. First");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Backspace");
  await expectOutline(editor, ["1. First", ""]);
  await editor.pressSequentially("2. ");
  await expectOutline(editor, ["1. First", "2. "]);
  await page.keyboard.press("Backspace");
  await editor.pressSequentially("Plain");
  await expectOutline(editor, ["1. First", "Plain"]);
});

test("Enter splits a line, and what is under it follows the second half", async ({
  page,
}) => {
  const under = () => [text("nested", [text("deep")])];
  const types = [
    "paragraph",
    "bulletListItem",
    "numberedListItem",
    "heading",
    "quote",
    "checkListItem",
  ] as const;
  // Dividers keep the cases of one note apart.
  const editor = await openNote(page, [
    ...types.flatMap((type) => [
      block(type, "abcdef", { children: under() }),
      block("divider"),
    ]),
    block("paragraph", "abcdef", { children: under() }),
    block("divider"),
    block("paragraph", "abcdef", { children: under() }),
  ]);
  const whole = lines(editor).filter({ hasText: /^abcdef$/ });
  await expect(whole).toHaveCount(types.length + 2);
  for (let index = 0; index < types.length; index++) {
    await placeCaret(whole.first(), 3);
    await page.keyboard.press("Enter");
    await expect(whole).toHaveCount(types.length + 1 - index);
    // The caret starts the second half.
    await page.keyboard.type("|");
  }
  await placeCaret(whole.first(), 0);
  await page.keyboard.press("Enter");
  await page.keyboard.type("|");
  await placeCaret(whole.first(), 6);
  await page.keyboard.press("Enter");
  await page.keyboard.type("|");
  const split = (first: string, second: string) => [
    first,
    second,
    "  nested",
    "    deep",
  ];
  await expectOutline(editor, [
    ...split("abc", "|def"),
    ...split("• abc", "• |def"),
    ...split("1. abc", "2. |def"),
    ...split("abc", "|def"),
    ...split("abc", "|def"),
    ...split("abc", "|def"),
    ...split("", "|abcdef"),
    ...split("abcdef", "|"),
  ]);
  await expect(editor.getByRole("checkbox")).toHaveCount(2);
});

test("Backspace at the start of a line joins it to what is above", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("heading", "Title", { children: [text("First child")] }),
    text("Writing", [text("Second child")]),
    block("divider"),
    text("Above"),
    block("quote", "Quoted"),
    block("divider"),
    block("heading", "After a divider"),
    block("divider"),
    block("toggleListItem", "", { children: [text("Inside")] }),
    block("heading", "Into the toggle"),
    block("divider"),
    block("numberedListItem", ""),
    block("heading", "Over the number", { children: [text("Kept")] }),
  ]);
  const backspaceAt = async (words: string) => {
    await placeCaret(lines(editor).filter({ hasText: words }), 0);
    await page.keyboard.press("Backspace");
    await page.keyboard.type("|");
  };
  await expect(editor.getByRole("heading")).toHaveCount(4);
  await backspaceAt("Writing");
  await expect(editor.getByRole("heading").first()).toHaveText("Title|Writing");
  await backspaceAt("Quoted");
  await expect(editor.locator("blockquote")).toHaveCount(0);
  // There is no text to join, so the heading becomes ordinary text.
  await backspaceAt("After a divider");
  await expect(editor.getByRole("separator")).toHaveCount(4);
  await backspaceAt("Into the toggle");
  await backspaceAt("Over the number");
  await expect(editor.getByRole("heading")).toHaveText([
    "Title|Writing",
    "|Over the number",
  ]);
  const joined = [
    "Title|Writing",
    "  First child",
    "  Second child",
    "Above|Quoted",
    "|After a divider",
    "|Into the toggle",
    "  Inside",
    "|Over the number",
    "  Kept",
  ];
  await expectOutline(editor, joined);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, joined);
});

test("Enter and Backspace stay inside a nested list", async ({ page }) => {
  const nested = (type: Parameters<typeof block>[0]) =>
    text(`Around ${type}`, [
      block(type, "Previous"),
      block(type, "", { children: [text("Keep me")] }),
    ]);
  const editor = await openNote(page, [
    text("Leave with Enter", [
      block("numberedListItem", "First"),
      block("numberedListItem", "Following"),
    ]),
    text("Clear with Backspace", [
      block("numberedListItem", "Before"),
      block("numberedListItem", "Second"),
      block("numberedListItem", "After"),
    ]),
    nested("bulletListItem"),
    nested("numberedListItem"),
    text("Tail"),
  ]);
  await placeCaret(lines(editor).filter({ hasText: "First" }));
  await page.keyboard.press("Enter");
  await expect(lines(editor)).toHaveCount(17);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Outside the list");
  await placeCaret(lines(editor).filter({ hasText: "Second" }), 0);
  await page.keyboard.press("Backspace");
  await page.keyboard.type("|");
  // Emptied one by one, the first empty line is always the next case.
  const empty = lines(editor).filter({ hasText: /^$/ });
  for (const count of [1, 0]) {
    await placeCaret(empty.first());
    await page.keyboard.press("Backspace");
    await page.keyboard.type("Cleared");
    await expect(empty).toHaveCount(count);
  }
  await expectOutline(editor, [
    "Leave with Enter",
    "  1. First",
    "  Outside the list",
    "  1. Following",
    "Clear with Backspace",
    "  1. Before",
    "  |Second",
    "  1. After",
    "Around bulletListItem",
    "  • Previous",
    "  Cleared",
    "    Keep me",
    "Around numberedListItem",
    "  1. Previous",
    "  Cleared",
    "    Keep me",
    "Tail",
  ]);
});

test("numbers follow the list while it changes, also in a copy", async ({
  page,
}) => {
  const item = (content: string, start?: number) =>
    block("numberedListItem", content, {
      props: start === undefined ? {} : { start },
    });
  const editor = await openNote(page, [
    item("Four", 4),
    item("Gone"),
    item("Six"),
    text("Tail"),
    text("Break"),
    item("Nine", 9),
  ]);
  const line = (words: string) => lines(editor).filter({ hasText: words });
  await expectOutline(editor, [
    "4. Four",
    "5. Gone",
    "6. Six",
    "Tail",
    "Break",
    "9. Nine",
  ]);
  await placeCaret(line("Four"));
  await page.keyboard.press("Enter");
  await page.keyboard.type("New");
  await placeCaret(line("Tail"));
  await page.keyboard.press("ControlOrMeta+Shift+7");
  await expectOutline(editor, [
    "4. Four",
    "5. New",
    "6. Gone",
    "7. Six",
    "8. Tail",
    "Break",
    "9. Nine",
  ]);
  await selectLines(line("Gone"));
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expectOutline(editor, [
    "4. Four",
    "5. New",
    "6. Six",
    "7. Tail",
    "Break",
    "9. Nine",
  ]);
  await selectLines(lines(editor).first(), lines(editor).last());
  const plain = await copied(editor);
  expect(plain).toContain("4. Four\n5. New\n6. Six\n7. Tail");
  expect(plain).toContain("Break\n\n9. Nine");
});

test("a list turns into another list, with what is nested in it", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("bulletListItem", "One", { children: [text("Nested")] }),
    block("bulletListItem", "Two"),
  ]);
  await expectOutline(editor, ["• One", "  Nested", "• Two"]);
  const ids = await savedIds(page);
  await selectLines(lines(editor).first(), lines(editor).last());
  await page.getByRole("button", { name: "Block type" }).click();
  await page
    .getByRole("menuitemradio", { exact: true, name: "Numbered list" })
    .click();
  await expectOutline(editor, ["1. One", "  Nested", "2. Two"]);
  await expectSelected(page, "One Nested Two");
  expect(await copied(editor)).toMatch(/1\. One[\s\S]*2\. Two/);
  await expect
    .poll(async () => (await savedBlocks(page)).map(({ type }) => type))
    .toEqual(["numberedListItem", "numberedListItem"]);
  expect(await savedIds(page)).toEqual(ids);
});

test("deleting everything leaves a line to write on, and undo brings it back", async ({
  page,
  isMobile,
}) => {
  const editor = await openNote(page, [
    block("heading", "Title", { children: [text("Under it")] }),
    text("Last"),
  ]);
  const before = ["Title", "  Under it", "Last"];
  await expectOutline(editor, before);
  const ids = await savedIds(page);
  await selectLines(lines(editor).first(), lines(editor).last());
  await page.keyboard.press("Backspace");
  await expectOutline(editor, [""]);
  await page.keyboard.type("Fresh");
  await expectOutline(editor, ["Fresh"]);
  await expect(editor.getByRole("heading")).toHaveCount(0);
  const undo = page.getByRole("button", { exact: true, name: "Undo" });
  for (let step = 0; step < 3; step++) {
    if ((await lines(editor).count()) === 3) break;
    if (isMobile) await undo.click();
    else await page.keyboard.press("ControlOrMeta+z");
  }
  await expectOutline(editor, before);
  await expect(editor.getByRole("heading")).toHaveText("Title");
  await expect(saveStatus(page)).toContainText("Saved");
  await expect.poll(() => savedIds(page)).toEqual(ids);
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

test("pasting blocks that Journl cannot read changes nothing", async ({
  page,
}) => {
  const editor = await openNote(page, [
    text("First"),
    block("heading", "Copied", { props: { level: 2 } }),
    text("Keep this"),
  ]);
  await selectLines(lines(editor).first(), lines(editor).last());
  const html = await copied(editor, "text/html");
  // As if a newer version, with more kinds of headings, had copied it.
  const newer = html.replace(
    /(level(?:"|&quot;):)2/g,
    (_, before) => `${before}9`,
  );
  expect(newer).not.toBe(html);
  await placeCaret(lines(editor).last(), 5);
  for (let index = 0; index < 4; index++)
    await page.keyboard.press("Shift+ArrowRight");
  await expectSelected(page, "this");
  await paste(editor, { "text/html": newer, "text/plain": "" });
  await expectOutline(editor, ["First", "Copied", "Keep this"]);
  await expectSelected(page, "this");
  await paste(editor, { "text/html": "<b>that</b>", "text/plain": "that" });
  await expectOutline(editor, ["First", "Copied", "Keep that"]);
  await expect(saveStatus(page)).toContainText("Saved");
});

test("a nested list in the form of Google Docs keeps every line, and adds none", async ({
  page,
}) => {
  const editor = await openNote(page, [block("paragraph", "")]);
  await placeCaret(lines(editor).first(), 0);
  // Google Docs puts the inner list beside the items, not inside one.
  await paste(editor, {
    "text/html":
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><ul><li aria-level="1"><p><span>Pack</span></p></li><ul><li aria-level="2"><p><span>Tent</span></p></li><ul><li aria-level="3"><p><span>Pegs</span></p></li></ul><li aria-level="2"><p><span>Stove</span></p></li></ul><li aria-level="1"><p><span>Leave</span></p></li></ul></b><br class="Apple-interchange-newline">',
    "text/plain": "Pack\nTent\nPegs\nStove\nLeave",
  });
  const pasted = ["• Pack", "  • Tent", "    • Pegs", "  • Stove", "• Leave"];
  await expectOutline(editor, pasted);
  await page.reload();
  await expectOutline(editor, pasted);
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

test("formatting in the form of Google Docs is kept, and its links get no line", async ({
  page,
}) => {
  const editor = await openNote(page, [block("paragraph", "")]);
  await editor.click();
  const span = (style: string, words: string) =>
    `<span style="font-size:11pt;font-weight:400;font-style:normal;text-decoration:none;${style}">${words}</span>`;
  await paste(editor, {
    "text/html": `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr">${span("", "Bring ")}${span("font-weight:700", "bold")}${span("", " and ")}${span("font-style:italic", "italic")}${span("text-decoration:underline", "under")}${span("text-decoration:line-through", "struck")}</p><p dir="ltr"><a href="https://example.com/" style="text-decoration:none">${span("text-decoration:underline", "link")}</a></p></b><br class="Apple-interchange-newline">`,
    "text/plain": "Bring bold and italicunderstruck\nlink",
  });
  await expectOutline(editor, ["Bring bold and italicunderstruck", "link"]);
  const expectFormats = async () => {
    await expect(editor.locator("strong")).toHaveText(["bold"]);
    await expect(editor.locator("em")).toHaveText(["italic"]);
    await expect(editor.locator("u")).toHaveText(["under"]);
    await expect(editor.locator("s")).toHaveText(["struck"]);
    await expect(editor.locator("a")).toHaveText(["link"]);
  };
  await expectFormats();
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectFormats();
});

test("code that is pasted into another code block is exactly what was copied", async ({
  page,
}) => {
  const code = "if (a) {\n  b();\n}";
  const editor = await openNote(page, [
    block("codeBlock", code),
    block("codeBlock", "// next"),
  ]);
  const blocks = editor.locator("pre");
  await placeCaret(blocks.first(), 0);
  for (let index = 0; index < code.length; index++)
    await page.keyboard.press("Shift+ArrowRight");
  await settle(page);
  await page.keyboard.press("ControlOrMeta+c");
  await placeCaret(blocks.last(), 0);
  await page.keyboard.press("ControlOrMeta+v");
  await expect
    .poll(() => blocks.evaluateAll((all) => all.map((pre) => pre.textContent)))
    .toEqual([code, `${code}// next`]);
});

test("a word takes the kind of the empty line where it is pasted, and a whole heading brings its own", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("heading", "Packing list", { props: { level: 2 } }),
    text(""),
    block("bulletListItem", ""),
    text(""),
    block("bulletListItem", ""),
  ]);
  const heading = lines(editor).first();
  const copy = async (length: number) => {
    await placeCaret(heading, 0);
    for (let index = 0; index < length; index++)
      await page.keyboard.press("Shift+ArrowRight");
    await settle(page);
    await page.keyboard.press("ControlOrMeta+c");
  };
  const pasteOn = async (index: number) => {
    await placeCaret(lines(editor).nth(index), 0);
    await page.keyboard.press("ControlOrMeta+v");
  };
  await copy("Packing".length);
  await expectSelected(page, "Packing");
  await pasteOn(1);
  await pasteOn(2);
  await copy("Packing list".length);
  await expectSelected(page, "Packing list");
  await pasteOn(3);
  await pasteOn(4);
  const expectWritten = async () => {
    await expectOutline(editor, [
      "Packing list",
      "Packing",
      "• Packing",
      "Packing list",
      "• Packing list",
    ]);
    await expect(editor.locator("h2")).toHaveText([
      "Packing list",
      "Packing list",
    ]);
  };
  await expectWritten();
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectWritten();
});
