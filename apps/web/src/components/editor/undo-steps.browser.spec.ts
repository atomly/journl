import type { Locator, Page } from "@playwright/test";
import { block, openNote } from "~/testing/browser/document-writer";
import { expect, requests, test } from "~/testing/browser/fixtures";
import {
  cut,
  expectOutline,
  lines,
  pageText,
  paste,
  placeCaret,
  saveStatus,
  selectLines,
} from "~/testing/browser/writing";

const text = (content: string) => block("paragraph", content);

async function boxOf(line: Locator) {
  const box = await line.boundingBox();
  if (!box) throw new Error("The line is not on the page");
  return box;
}

/**
 * Yjs puts changes within half a second together. With a clock that stands
 * still, that is every change that isn't a step of its own. Stop it before the
 * page loads, because Yjs keeps the clock that it finds then.
 */
const stopClock = (page: Page) => page.clock.setFixedTime(new Date());

test("undo takes back one thing at a time, also after quick typing", async ({
  page,
}) => {
  const editor = await openNote(page, [text("Above"), text("")]);
  await placeCaret(lines(editor).last());
  await page.keyboard.type("one");
  await page.keyboard.press("Tab");
  await page.keyboard.type("two");
  await expectOutline(editor, ["Above", "  onetwo"]);
  for (const undone of [
    ["Above", "  one"],
    ["Above", "one"],
    ["Above", ""],
  ]) {
    await page.keyboard.press("ControlOrMeta+z");
    await expectOutline(editor, undone);
  }
  await expect(saveStatus(page)).toContainText("Saved");
});

test("undo removes a pasted link that could not load, and not what was typed since", async ({
  page,
}) => {
  const editor = await openNote(page, [text("See this"), text("Other")]);
  let fail = () => {};
  const failed = new Promise<void>((resolve) => {
    fail = resolve;
  });
  await page.route(requests.lookups, async (route) => {
    await failed;
    await route.abort();
  });
  await placeCaret(lines(editor).first(), "See ".length);
  await paste(editor, { "text/plain": "https://example.com/plants" });
  await expect(editor.locator("a")).toHaveCount(1);
  await placeCaret(lines(editor).last());
  await page.keyboard.type(" words");
  fail();
  const address = "See https://example.com/plantsthis";
  await expectOutline(editor, [address, "Other words"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, [address, "Other"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, ["See this", "Other"]);
  await expect(saveStatus(page)).toContainText("Saved");
});

test("two quick choices in the toolbar are two steps", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "A phone has these choices in the bar of a block");
  await stopClock(page);
  const editor = await openNote(page, [text("Some words")]);
  const line = lines(editor).first();
  await selectLines(line);
  const colors = page.getByRole("button", { exact: true, name: "Colors" });
  for (const color of ["Text red", "Highlight blue"]) {
    await colors.click();
    await page.getByRole("button", { exact: true, name: color }).click();
  }
  await page.getByRole("button", { exact: true, name: "Bold" }).click();
  await page.keyboard.press("ControlOrMeta+i");
  const looks = () =>
    line.evaluate((element) => {
      const word = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const parent = word.nextNode()?.parentElement;
      const has = (tag: string) => Boolean(parent?.closest(tag));
      return {
        bold: has("strong"),
        colored: has('[style*="text-red"]'),
        highlighted: has('[style*="background-blue"]'),
        italic: has("em"),
      };
    });
  const all = { bold: true, colored: true, highlighted: true, italic: true };
  await expect.poll(looks).toEqual(all);
  for (const left of [
    { ...all, italic: false },
    { ...all, bold: false, italic: false },
    { bold: false, colored: true, highlighted: false, italic: false },
    { bold: false, colored: false, highlighted: false, italic: false },
  ]) {
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(looks).toEqual(left);
  }
});

test("a box, and the language of code, are steps of their own", async ({
  page,
}) => {
  await stopClock(page);
  const editor = await openNote(page, [
    block("checkListItem", "Milk"),
    block("checkListItem", "Bread"),
    block("codeBlock", "let a", { props: { language: "typescript" } }),
  ]);
  const boxes = editor.getByRole("checkbox", {
    name: "Checklist item complete",
  });
  const language = editor.getByRole("combobox", { name: "Code language" });
  const now = async () => ({
    boxes: [await boxes.first().isChecked(), await boxes.last().isChecked()],
    language: await language.innerText(),
  });
  await placeCaret(lines(editor).first());
  await boxes.first().click();
  await boxes.last().click();
  await language.click();
  await page.getByRole("option", { name: "Plain text" }).click();
  await expect
    .poll(now)
    .toEqual({ boxes: [true, true], language: "Plain text" });
  await expect(pageText(page)).toBeFocused();
  for (const left of [
    { boxes: [true, true], language: "typescript" },
    { boxes: [true, false], language: "typescript" },
    { boxes: [false, false], language: "typescript" },
  ]) {
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(now).toEqual(left);
  }
});

test("what is pasted or cut is a step of its own", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "Selects with a mouse");
  await stopClock(page);
  const editor = await openNote(page, [text("One"), text("Two")]);
  await placeCaret(lines(editor).first());
  await page.keyboard.type(" and");
  await paste(editor, { "text/plain": " more" });
  await paste(editor, { "text/plain": " again" });
  await expectOutline(editor, ["One and more again", "Two"]);
  await selectLines(lines(editor).last());
  await cut(editor);
  await expectOutline(editor, ["One and more again", ""]);
  for (const undone of [
    ["One and more again", "Two"],
    ["One and more", "Two"],
    ["One and", "Two"],
    ["One", "Two"],
  ]) {
    await page.keyboard.press("ControlOrMeta+z");
    await expectOutline(editor, undone);
  }
});

test("words that are dragged to another line are a step of their own", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "Drags with a mouse");
  const content = ["One", "Two", "Three", "Four"];
  await stopClock(page);
  const editor = await openNote(page, content.map(text));
  const words = lines(editor).first();
  await placeCaret(words);
  await page.keyboard.type("!");
  await selectLines(words);
  const from = await boxOf(words);
  // The toolbar and "Quote to assistant" can cover the lines beside it.
  const to = await boxOf(lines(editor).last());
  await page.mouse.move(from.x + 10, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 40, to.y + to.height / 2, { steps: 5 });
  await page.mouse.move(to.x + 2, to.y + to.height / 2, { steps: 5 });
  await page.mouse.up();
  await expectOutline(editor, ["", "Two", "Three", "One!Four"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, ["One!", "Two", "Three", "Four"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, content);
});
