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

    for (const [name, content] of [
      ["a line with text", "text"],
      ["an empty line", ""],
    ] as const)
      test(`a letter that is taken back leaves the start of ${name} alone`, {
        tag: "@computer",
      }, async ({ page }) => {
        const editor = await openNote(page, [text("Above"), text(content)]);
        await placeCaret(lines(editor).last(), 0);
        const input = await InputMethod.open(page);
        await input.compose("k");
        await input.compose("");
        await page.keyboard.type("!");
        await expectOutline(editor, ["Above", `!${content}`]);
      });

    test("the cursor in front of an unfinished word doesn't join the lines", async ({
      page,
    }) => {
      const editor = await openNote(page, [text("Above"), text("")]);
      await placeCaret(lines(editor).last(), 0);
      const input = await InputMethod.open(page);
      await input.compose("にほん");
      await input.compose("にほん", 0);
      await input.accept("日本");
      await expectOutline(editor, ["Above", "日本"]);
      await expect(saveStatus(page)).toContainText("Saved");
    });

    test("Enter and Backspace work after a word", async ({ page }) => {
      const editor = await openNote(page, [text("Above")]);
      await placeCaret(lines(editor).first());
      const input = await InputMethod.open(page);
      await input.compose(" now");
      await input.accept(" now");
      await page.keyboard.press("Enter");
      await input.compose("next");
      await input.accept("next");
      await expectOutline(editor, ["Above now", "next"]);
      await placeCaret(lines(editor).last(), 0);
      await page.keyboard.press("Backspace");
      await expectOutline(editor, ["Above nownext"]);
    });

    test("a word never replaces selected blocks", { tag: "@computer" }, async ({
      page,
    }) => {
      const editor = await openNote(page, [text("First"), text("Last")]);
      await selectBlocks(lines(editor).first(), lines(editor).last());
      await expect.poll(() => copied(editor)).toContain("Last");
      const input = await InputMethod.open(page);
      await input.compose("k");
      await input.compose("ka");
      await input.accept("か");
      await expectOutline(editor, ["First", "Lastか"]);
    });

    for (const [name, role, last] of [
      ["a divider", "separator", () => block("divider")],
      [
        "a card",
        "article",
        () =>
          block("referenceCard", undefined, {
            props: pointsTo({ url: "https://example.com/" }),
          }),
      ],
      [
        "a table",
        "table",
        () =>
          block("table", {
            rows: [{ cells: [{ content: "cell", type: "tableCell" }] }],
            type: "tableContent",
          }),
      ],
    ] as const)
      test(`a word never replaces selected blocks that end with ${name}`, async ({
        page,
      }) => {
        const editor = await openNote(page, [
          text("First"),
          last(),
          text("Below"),
        ]);
        const target = editor.getByRole(role);
        await expect(target).toBeVisible();
        await selectBlocks(lines(editor).first(), target);
        await expect.poll(() => copied(editor)).toContain("First");
        const input = await InputMethod.open(page);
        await input.compose("k");
        await input.compose("ka");
        await input.accept("か");
        // The word stands on a line of its own. A phone can keep the first
        // letter: its key doesn't say whether it writes or deletes.
        await expect
          .poll(async () => (await outline(editor)).join("\n"))
          .toMatch(
            device === "Android"
              ? /^First\nk?か\nBelow$/
              : /^First\nか\nBelow$/,
          );
        await expect(target).toHaveCount(1);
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
