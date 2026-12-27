import { browserFixture } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";
import {
  expectOutline,
  lines,
  saveStatus,
  settle,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

/**
 * Go to the start of the heading, and give the page time to follow. Home does
 * nothing on some platforms, so check it.
 */
async function goToHeadingStart(editor: ReturnType<typeof journalEditor>) {
  const page = editor.page();
  await page.keyboard.press("Home");
  await expect
    .poll(() =>
      editor.locator("h2").evaluate((heading) => {
        const selection = getSelection();
        if (!selection?.isCollapsed || !heading.contains(selection.anchorNode))
          return;
        const before = document.createRange();
        before.setStart(heading, 0);
        before.setEnd(selection.anchorNode ?? heading, selection.anchorOffset);
        return before.toString();
      }),
    )
    .toBe("");
  await settle(page);
}

test("Backspace at a heading start merges it into the paragraph above", async ({
  page,
}, info) => {
  const date = `${1989 + info.repeatEachIndex}-04-0${info.project.name === "desktop-chromium" ? "1" : "2"}`;
  await page.goto(`${home}/journal/${date}`);
  const editor = journalEditor(page, date);
  await expect(editor).toBeVisible();
  await editor.focus();
  await page.keyboard.type("Above text");
  await page.keyboard.press("Enter");
  await page.keyboard.type("## ");
  await page.keyboard.insertText("hello");
  await expect(editor.locator("h2")).toContainText("hello");
  await goToHeadingStart(editor);
  await page.keyboard.press("Backspace");
  await expect(editor.getByRole("heading")).toHaveCount(0);
  await expectOutline(editor, ["Above texthello"]);
  // The next letter lands where the two texts meet.
  await page.keyboard.type("|");
  await expectOutline(editor, ["Above text|hello"]);
  await expect(saveStatus(page)).toContainText("Saved");
});

test("Backspace at a heading start consumes the empty block above it", async ({
  page,
}, info) => {
  const date = `${1989 + info.repeatEachIndex}-04-0${info.project.name === "desktop-chromium" ? "5" : "6"}`;
  await page.goto(`${home}/journal/${date}`);
  const editor = journalEditor(page, date);
  await expect(editor).toBeVisible();
  await editor.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("## ");
  await page.keyboard.insertText("Hello");
  await expect(editor.locator("h2")).toContainText("Hello");
  await expect(lines(editor)).toHaveText(["", "", "", "Hello"]);
  await goToHeadingStart(editor);
  await page.keyboard.press("Backspace");
  await expect(lines(editor)).toHaveText(["", "", "Hello"]);
  await expect(editor.locator("h2")).toHaveText("Hello");
  // The caret stays at the start of the heading.
  await page.keyboard.type("|");
  await expect(editor.locator("h2")).toHaveText("|Hello");
  await expect(lines(editor)).toHaveText(["", "", "|Hello"]);
  await expect(saveStatus(page)).toContainText("Saved");
});

test("Backspace at a leading heading start keeps its text as a paragraph", async ({
  page,
}, info) => {
  const date = `${1989 + info.repeatEachIndex}-04-0${info.project.name === "desktop-chromium" ? "3" : "4"}`;
  await page.goto(`${home}/journal/${date}`);
  const editor = journalEditor(page, date);
  await expect(editor).toBeVisible();
  await editor.focus();
  await page.keyboard.type("## ");
  await page.keyboard.insertText("hello");
  await expect(editor.locator("h2")).toContainText("hello");
  await goToHeadingStart(editor);
  await page.keyboard.press("Backspace");
  await expect(editor.getByRole("heading")).toHaveCount(0);
  await expectOutline(editor, ["hello"]);
  await page.keyboard.type("|");
  await expectOutline(editor, ["|hello"]);
});
