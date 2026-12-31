import { block, openNote, pointsTo } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { InputMethod } from "~/testing/browser/input-method";
import {
  copied,
  expectOutline,
  lines,
  outline,
  placeCaret,
  saveStatus,
  selectBlocks,
} from "~/testing/browser/writing";

const text = (content: string) => block("paragraph", content);

test.beforeEach(({ browserName }) => {
  test.skip(
    browserName !== "chromium",
    "Only Chromium can act as an input method in a test",
  );
});

const android =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

for (const device of ["a computer", "Android"])
  test.describe(`on ${device}`, () => {
    // Android behaves differently in the editor. It isn't a real phone.
    if (device === "Android") test.use({ userAgent: android });

    test("an input method writes where the cursor is", {
      tag: "@computer",
    }, async ({ page }) => {
      const editor = await openNote(page, [text("Above"), text("")]);
      const line = lines(editor);
      const input = await InputMethod.open(page);

      // A letter that is taken back leaves the start of the line alone.
      await placeCaret(line.last(), 0);
      await input.compose("k");
      await input.compose("");
      await expectOutline(editor, ["Above", ""]);

      // The cursor goes in front of the unfinished word.
      await input.compose("にほん");
      await input.compose("にほん", 0);
      await input.accept("日本");
      await expectOutline(editor, ["Above", "日本"]);
      await placeCaret(line.last(), 0);
      await input.compose("k");
      await input.compose("");
      await expectOutline(editor, ["Above", "日本"]);

      // Right after the keys that move the cursor.
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("End");
      await input.compose("´");
      await input.accept("é");
      await page.keyboard.press("Enter");
      await input.compose("next");
      await input.accept("next");
      await expectOutline(editor, ["Aboveé", "next", "日本"]);

      await placeCaret(line.nth(1), 0);
      await page.keyboard.press("Backspace");
      await expectOutline(editor, ["Aboveénext", "日本"]);
      await expect(saveStatus(page)).toContainText("Saved");
    });

    test("a word never replaces selected blocks", { tag: "@computer" }, async ({
      page,
    }) => {
      const website = pointsTo({ url: "https://example.com/" });
      const editor = await openNote(page, [
        text("First"),
        block("referenceCard", undefined, { props: website }),
        text("Below"),
      ]);
      const card = editor.getByRole("article");
      const input = await InputMethod.open(page);
      const write = async () => {
        await input.compose("k");
        await input.compose("ka");
        await input.accept("か");
      };
      await selectBlocks(lines(editor).first(), lines(editor).last());
      await expect.poll(() => copied(editor)).toContain("Below");
      await write();
      await expectOutline(editor, ["First", "Belowか"]);

      // A card has no text to write in, so the word gets a line of its own.
      await selectBlocks(lines(editor).first(), card);
      await expect.poll(() => copied(editor)).not.toContain("Below");
      await write();
      // A phone can keep the first letter: its key doesn't say whether it
      // writes or deletes.
      await expect
        .poll(async () => (await outline(editor)).join("\n"))
        .toMatch(
          device === "Android"
            ? /^First\nk?か\nBelowか$/
            : /^First\nか\nBelowか$/,
        );
      await expect(card).toHaveCount(1);
      await expect(saveStatus(page)).toContainText("Saved");
    });

    if (device === "Android")
      test("the keyboard deletes selected blocks without saying Backspace", {
        tag: "@computer",
      }, async ({ page }) => {
        const editor = await openNote(page, [
          text("First"),
          block("divider"),
          text("Below"),
        ]);
        const divider = editor.getByRole("separator");
        await selectBlocks(lines(editor).first(), divider);
        await expect.poll(() => copied(editor)).toContain("First");
        const input = await InputMethod.open(page);
        await input.erase();
        await expect(divider).toHaveCount(0);
        await expectOutline(editor, ["Below"]);
        await expect(saveStatus(page)).toContainText("Saved");
      });
  });
