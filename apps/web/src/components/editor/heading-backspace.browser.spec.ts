import type { Editor } from "@tiptap/core";
import { browserFixture } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const writingState = (element: HTMLElement) => {
  const { editor } = element as HTMLElement & { editor: Editor };
  const { $from } = editor.state.selection;
  return {
    caret: $from.parentOffset,
    text: editor.state.doc.textContent,
    type: $from.parent.type.name,
  };
};

/** The browser can expose its DOM range before ProseMirror applies it; wait
 * for the engine's own selection before driving block-boundary keys. */
const headingCaretStart = (element: HTMLElement) => {
  const { editor } = element as HTMLElement & { editor: Editor };
  const { $from } = editor.state.selection;
  return { caret: $from.parentOffset, type: $from.parent.type.name };
};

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
  await page.keyboard.press("Home");
  await expect
    .poll(() => editor.evaluate(headingCaretStart))
    .toEqual({
      caret: 0,
      type: "heading",
    });
  await page.keyboard.press("Backspace");
  await expect(editor.locator("h2")).toHaveCount(0);
  await expect
    .poll(() => editor.evaluate(writingState))
    .toEqual({
      caret: "Above text".length,
      text: "Above texthello",
      type: "paragraph",
    });
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
});

const blockSummary = (element: HTMLElement) => {
  const { editor } = element as HTMLElement & { editor: Editor };
  const blocks: string[] = [];
  editor.state.doc.forEach((node) => {
    blocks.push(`${node.firstChild?.type.name ?? ""}:${node.textContent}`);
  });
  return { blocks };
};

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
  await page.keyboard.press("Home");
  await expect
    .poll(() => editor.evaluate(headingCaretStart))
    .toEqual({
      caret: 0,
      type: "heading",
    });
  await page.keyboard.press("Backspace");
  await expect(editor.locator("h2")).toContainText("Hello");
  await expect
    .poll(() => editor.evaluate(blockSummary))
    .toEqual({
      blocks: ["paragraph:", "paragraph:", "heading:Hello"],
    });
  await expect
    .poll(() => editor.evaluate(headingCaretStart))
    .toEqual({
      caret: 0,
      type: "heading",
    });
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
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
  await page.keyboard.press("Home");
  await expect
    .poll(() => editor.evaluate(headingCaretStart))
    .toEqual({
      caret: 0,
      type: "heading",
    });
  await page.keyboard.press("Backspace");
  await expect(editor.locator("h2")).toHaveCount(0);
  await expect
    .poll(() => editor.evaluate(writingState))
    .toEqual({
      caret: 0,
      text: "hello",
      type: "paragraph",
    });
});
