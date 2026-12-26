import { block, openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  lines,
  outline,
  placeCaret,
  saveStatus,
} from "~/testing/browser/writing";

const text = (content: string) => block("paragraph", content);

for (const typed of ["# ", "> ", "---"])
  for (const below of ["Below", undefined])
    for (const key of ["Backspace", "Shift+Backspace"])
      test(`the next word stays behind "${typed}" after ${key} brings it back${below ? "" : ", on the last line"}`, async ({
        page,
      }) => {
        const others = below ? [below] : [];
        const editor = await openNote(page, [text(""), ...others.map(text)]);
        await placeCaret(lines(editor).first());
        await page.keyboard.type(typed);
        // The typed text turned into a heading, a quote or a divider.
        await expect(
          editor.locator("h1, blockquote").or(editor.getByRole("separator")),
        ).toHaveCount(1);
        await page.keyboard.press(key);
        await page.keyboard.type("hello");
        await expect
          .poll(() => outline(editor))
          .toEqual([`${typed}hello`, ...others]);
        await expect(saveStatus(page)).toContainText("Saved");
        await expect(async () => {
          await page.keyboard.press("ControlOrMeta+z");
          await expect
            .poll(() => outline(editor), { timeout: 500 })
            .toEqual(["", ...others]);
        }).toPass();
      });
