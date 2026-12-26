import { block, openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  expectOutline,
  lines,
  outline,
  placeCaret,
  saveStatus,
} from "~/testing/browser/writing";

const text = (content: string) => block("paragraph", content);
/** An empty quote and an empty list item have to do the same. */
const empty = { "a list item": "bulletListItem", "a quote": "quote" } as const;
const around = {
  "a callout": "callout",
  "a list": "bulletListItem",
  "a toggle": "toggleListItem",
} as const;

for (const [name, type] of Object.entries(empty)) {
  test(`Enter in ${name} that is empty makes it ordinary text`, async ({
    page,
  }) => {
    const editor = await openNote(page, [
      text("Above"),
      block(type, ""),
      text("Below"),
    ]);
    const quotes = editor.locator("blockquote");
    await expect(quotes).toHaveCount(type === "quote" ? 1 : 0);
    const before = await outline(editor);
    await placeCaret(lines(editor).nth(1));
    await page.keyboard.press("Enter");
    await expectOutline(editor, ["Above", "", "Below"]);
    await expect(quotes).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expectOutline(editor, before);
    await expect(quotes).toHaveCount(type === "quote" ? 1 : 0);
    await page.keyboard.press("Enter");
    // An iPhone answers Enter a moment later, so wait before typing.
    await expect(quotes).toHaveCount(0);
    await expectOutline(editor, ["Above", "", "Below"]);
    await page.keyboard.type("Text");
    await expectOutline(editor, ["Above", "Text", "Below"]);
    await expect(saveStatus(page)).toContainText("Saved");
  });

  for (const [place, outer] of Object.entries(around))
    test(`Enter in ${name} that is empty moves it out of ${place}`, async ({
      page,
    }) => {
      const editor = await openNote(page, [
        text("Above"),
        block(outer, "Outer", { children: [text("Inside"), block(type, "")] }),
        text("Below"),
      ]);
      await expect(lines(editor).last()).toHaveText("Below");
      const before = await outline(editor);
      const withInner = (line: string) => [
        ...before.slice(0, -2),
        line,
        ...before.slice(-1),
      ];
      const inner = before.at(-2) ?? "";
      expect(inner).toMatch(/^ /);
      await placeCaret(lines(editor).nth(before.length - 2));
      await page.keyboard.press("Enter");
      // It goes as far left as the line below, and is still what it was.
      const outside = withInner(inner.trimStart());
      await expectOutline(editor, outside);
      await page.keyboard.press("ControlOrMeta+z");
      await expectOutline(editor, before);
      // The second Enter makes it ordinary text.
      await page.keyboard.press("Enter");
      await expectOutline(editor, outside);
      await page.keyboard.press("Enter");
      await expect(editor.locator("blockquote")).toHaveCount(0);
      await expectOutline(editor, withInner(""));
      await page.keyboard.type("Text");
      await expectOutline(editor, withInner("Text"));
      await expect(saveStatus(page)).toContainText("Saved");
    });
}
