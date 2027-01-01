import type { Locator, Page } from "@playwright/test";
import { block, openNote } from "~/testing/browser/document-writer";
import {
  applyEditorLink,
  expect,
  expectSaved,
  test,
} from "~/testing/browser/fixtures";
import {
  expectOutline,
  expectSelected,
  lines,
  placeCaret,
  selectedText,
  selectLines,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

const SEEDS = "https://example.com/seeds";

const linkForm = (page: Page) =>
  page.getByRole("dialog").filter({ has: page.getByLabel("Link URL") });

/** The form opens at the text, close enough to see what it is for. */
async function expectBeside(form: Locator, text: Locator) {
  await expect
    .poll(async () => {
      const [box, line] = [await form.boundingBox(), await text.boundingBox()];
      if (!box || !line) return "missing";
      const gap = Math.max(
        box.y - (line.y + line.height),
        line.y - (box.y + box.height),
      );
      const width = form.page().viewportSize()?.width ?? 0;
      if (box.x < 0 || box.x + box.width > width) return "off the screen";
      return gap >= -2 && gap < 24 ? "beside" : `${Math.round(gap)} px away`;
    })
    .toBe("beside");
}

/** Drag the selected words to the start of a line. */
async function dragSelection(words: Locator, line: Locator, covers: Locator[]) {
  const { mouse } = words.page();
  const from = await words.boundingBox();
  const to = await line.boundingBox();
  if (!from || !to) throw new Error("The lines are not on the page");
  // On the words, which start behind the bullet.
  await mouse.move(from.x + 30, from.y + from.height / 2);
  await mouse.down();
  // A drag starts slowly. A jump would select from there instead.
  await mouse.move(to.x + 20, to.y + to.height / 2, { steps: 20 });
  for (const cover of covers) await expect(cover).toBeHidden();
  await mouse.move(to.x + 2, to.y + to.height / 2, { steps: 5 });
  await mouse.up();
}

for (const [name, type] of [
  ["a paragraph", "paragraph"],
  ["a heading", "heading"],
] as const) {
  test(`the toolbar leaves room above words in ${name}`, async ({
    isMobile,
    page,
  }) => {
    test.skip(isMobile, "On a phone the toolbar is at the top of the page");
    const editor = await openNote(page, [
      ...["One", "Two", "Three"].map((text) => block("paragraph", text)),
      block(type, "Seed list"),
    ]);
    await selectLines(lines(editor).last());
    const toolbar = page.getByRole("toolbar", { name: "Editor controls" });
    await expect
      .poll(async () => {
        const box = await toolbar.boundingBox();
        const top = await page.evaluate(
          () => getSelection()?.getRangeAt(0).getBoundingClientRect().top,
        );
        return box && top && Math.round(top - box.y - box.height);
      })
      .toBe(12);
  });
}

test("Mod+K asks for the address beside the selected words", {
  tag: "@computer",
}, async ({ page }) => {
  const editor = await openNote(page, [
    ...["One", "Two", "Read "].map((text) => block("paragraph", text)),
    block("paragraph", "Seed list"),
  ]);
  const line = lines(editor).last();
  await selectLines(line);
  // Typing @ is the way to link a note. Pasting puts an address on words.
  await expect(page.getByRole("button", { name: "Bold" })).toBeVisible();
  await expect(page.getByRole("button", { name: /link/i })).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+k");
  const form = linkForm(page);
  await expect(form.getByRole("textbox", { name: "Link URL" })).toBeFocused();
  await expect(form.getByRole("textbox", { name: "Link text" })).toHaveValue(
    "Seed list",
  );
  // There is no link to remove yet, and nothing to press to save one.
  await expect(form.getByRole("button")).toHaveCount(0);
  await expectBeside(form, line);

  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await expect(editor).toBeFocused();
  await expectSelected(page, "Seed list");

  await applyEditorLink(page, SEEDS);
  await expect(editor).toBeFocused();
  await expect(editor.getByRole("link", { name: "Seed list" })).toHaveAttribute(
    "href",
    SEEDS,
  );

  // Without words, the address is the text until there are other words.
  const read = lines(editor).filter({ hasText: "Read" });
  await placeCaret(read);
  await page.keyboard.press("ControlOrMeta+k");
  await form.getByLabel("Link URL").pressSequentially("example.com/pots");
  await expect(read).toHaveText("Read example.com/pots");
  await form.getByLabel("Link text").fill("the list");
  await expect(read).toHaveText("Read the list");
  await form.getByLabel("Link URL").press("Enter");
  await expectSaved(page);
  await page.reload();
  await expect(read).toHaveText("Read the list");
  await expect(read.getByRole("link", { name: "the list" })).toHaveAttribute(
    "href",
    "https://example.com/pots",
  );
});

test("selected words can be dragged, past the toolbar and the quote button", {
  tag: "@computer",
}, async ({ page }) => {
  // Yjs puts changes within half a second together. With a clock that stands
  // still, that is every change that isn't a step of its own.
  await page.clock.setFixedTime(new Date());
  const editor = await openNote(page, [
    block("bulletListItem", "One", {
      children: [block("bulletListItem", "Two")],
    }),
    block("paragraph", "Three"),
  ]);
  const words = lines(editor).nth(1);
  const covers = [
    page.getByRole("toolbar", { name: "Editor controls" }),
    page.getByRole("button", { exact: true, name: "Quote to assistant" }),
  ];
  const before = ["• One", "  • Two!", "Three"];
  await placeCaret(words);
  await page.keyboard.type("!");

  // Each lies over one of the lines.
  for (const [target, after] of [
    ["One", ["• Two!One", "  • ", "Three"]],
    ["Three", ["• One", "  • ", "Two!Three"]],
  ] as const) {
    await selectLines(words);
    for (const cover of covers) await expect(cover).toBeVisible();
    await dragSelection(words, editor.getByText(target), covers);
    await expectOutline(editor, [...after]);
    // They are back beside the words.
    for (const cover of covers) await expect(cover).toBeVisible();
    await page.keyboard.press("ControlOrMeta+z");
    await expectOutline(editor, before);
  }

  // Also after something else got the focus.
  await selectLines(words);
  await page.getByRole("button", { name: "Toggle Sidebar" }).first().focus();
  await expect(editor).not.toBeFocused();
  await dragSelection(words, editor.getByText("Three"), covers);
  await expectOutline(editor, ["• One", "  • ", "Two!Three"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, before);
  // What was typed is a step before that.
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, ["• One", "  • Two", "Three"]);
});

test.describe("with a mouse", () => {
  test.use({
    hasTouch: false,
    isMobile: false,
    viewport: { height: 900, width: 1280 },
  });
  // They appear while someone still selects, on the next line.
  for (const [name, way, cover] of [
    ["the quote button", "down", "Quote to assistant"],
    ["the toolbar", "up", "Bold"],
  ] as const)
    test(`selecting goes on over ${name}`, { tag: "@phone" }, async ({
      page,
    }) => {
      const editor = await openNote(
        page,
        ["Title", "One line", "Two words", "Three lines"].map((text) =>
          block("paragraph", text),
        ),
      );
      const middle = await editor.getByText("Two words").boundingBox();
      const next = await editor
        .getByText(way === "down" ? "Three lines" : "One line")
        .boundingBox();
      if (!middle || !next) throw new Error("The lines are not on the page");
      const y = middle.y + middle.height / 2;
      const button = page.getByRole("button", { exact: true, name: cover });
      // From the edge of the line, over its words.
      const ends = await editor.getByText("Two words").evaluate((line) => {
        const range = document.createRange();
        range.selectNodeContents(line);
        const { left, right } = range.getBoundingClientRect();
        return [left, right] as const;
      });
      const [from, to] = way === "down" ? ends : [ends[1], ends[0]];
      await page.mouse.move(from, y);
      await page.mouse.down();
      await page.mouse.move(to, y, { steps: 5 });
      await expect(button).toBeVisible();
      await expect.poll(() => selectedText(page)).toBe("Two words");
      const box = await button.boundingBox();
      if (!box) throw new Error("The button is not on the page");
      // Straight onto it, without a stop on the way.
      await page.mouse.move(box.x + box.width / 2, next.y + next.height / 2);
      await page.mouse.move(
        box.x + box.width / 2 + 1,
        next.y + next.height / 2,
      );
      await expect.poll(() => selectedText(page)).not.toBe("Two words");
      await page.mouse.up();
      expect(await selectedText(page)).toContain("Two words");
    });
});
