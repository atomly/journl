import type { Locator, Page } from "@playwright/test";
import { block, openNote, words } from "~/testing/browser/document-writer";
import { applyEditorLink, expect, test } from "~/testing/browser/fixtures";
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
    ...["One", "Two", "Three"].map((text) => block("paragraph", text)),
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
});

test("Mod+K in a link changes its address", async ({ page }) => {
  const link = {
    content: [words("the seed list")],
    href: SEEDS,
    type: "link" as const,
  };
  const editor = await openNote(page, [
    block("paragraph", [words("Read "), link, words(" today")]),
  ]);
  const line = lines(editor).first();
  await placeCaret(line, "Read the".length);
  await page.keyboard.press("ControlOrMeta+k");
  const form = linkForm(page);
  const address = form.getByRole("textbox", { name: "Link URL" });
  await expect(address).toHaveValue(SEEDS);
  await expectBeside(form, line);
  await address.fill("https://example.com/pots");
  await page.keyboard.press("Enter");
  await expect(form).toHaveCount(0);
  await expect(line).toHaveText("Read the seed list today");
  await expect(editor.getByRole("link")).toHaveAttribute(
    "href",
    "https://example.com/pots",
  );
});

test("the toolbar and the quote button make way for words that are dragged", {
  tag: "@computer",
}, async ({ isMobile, page }) => {
  const editor = await openNote(
    page,
    ["One", "Two", "Three"].map((text) => block("paragraph", text)),
  );
  const above = [
    page.getByRole("toolbar", { name: "Editor controls" }),
    page.getByRole("button", { exact: true, name: "Quote to assistant" }),
  ];
  /** To the start of a line that one of them lies over. */
  const dragWordsTo = async (line: Locator) => {
    await expectSelected(page, "Two");
    for (const cover of above) await expect(cover).toBeVisible();
    const from = await editor.getByText("Two").boundingBox();
    const to = await line.boundingBox();
    if (!from || !to) throw new Error("The lines are not on the page");
    await page.mouse.move(from.x + 10, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 20, to.y + to.height / 2, { steps: 5 });
    for (const cover of above) await expect(cover).toBeHidden();
    await page.mouse.move(to.x + 2, to.y + to.height / 2, { steps: 5 });
    await page.mouse.up();
  };
  await selectLines(lines(editor).nth(1));
  await dragWordsTo(lines(editor).first());
  await expectOutline(editor, ["TwoOne", "", "Three"]);
  await dragWordsTo(lines(editor).nth(1));
  await expectOutline(editor, ["One", "Two", "Three"]);
  // They are back beside the words.
  for (const cover of above) await expect(cover).toBeVisible();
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
