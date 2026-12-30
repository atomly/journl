import { block, openNote } from "~/testing/browser/document-writer";
import { expect, requests, test } from "~/testing/browser/fixtures";
import {
  expectOutline,
  lines,
  paste,
  placeCaret,
  saveStatus,
} from "~/testing/browser/writing";

const text = (content: string) => block("paragraph", content);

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
