import type { Page } from "@playwright/test";
import { block, openNote } from "~/testing/browser/document-writer";
import { expect, requests, test } from "~/testing/browser/fixtures";
import {
  expectOutline,
  lines,
  pageText,
  paste,
  placeCaret,
  saveStatus,
  selectLines,
} from "~/testing/browser/writing";

const text = (content: string) => block("paragraph", content);

/**
 * Yjs puts changes within half a second together. With a clock that stands
 * still, that is every change that isn't a step of its own.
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
  const editor = await openNote(page, [text("Some words")]);
  const line = lines(editor).first();
  await selectLines(line);
  await stopClock(page);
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
  await stopClock(page);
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
