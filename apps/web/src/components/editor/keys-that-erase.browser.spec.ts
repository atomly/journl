import type { Locator, Page } from "@playwright/test";
import {
  block,
  createNote,
  mention,
  openNote,
  pointsTo,
  words,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  caretLine,
  copied,
  expectOutline,
  lines,
  outline,
  placeCaret,
  saveStatus,
  selectBlocks,
  selectLines,
  settle,
} from "~/testing/browser/writing";

const text = (content: string, children?: ReturnType<typeof block>[]) =>
  block("paragraph", content, { children });
const table = () =>
  block("table", {
    rows: [
      {
        cells: [
          { content: "one", type: "tableCell" },
          { content: "two", type: "tableCell" },
        ],
      },
    ],
    type: "tableContent",
  });
const card = () =>
  block("referenceCard", undefined, {
    props: pointsTo({ url: "https://example.com/" }),
  });
const code = () =>
  block("codeBlock", "let a\nlet b", { props: { language: "typescript" } });
const nested = () => [
  text("Things to buy", [text("Soil"), text("Pots")]),
  text("Call Sam"),
];

const line = (editor: Locator, words: string) =>
  lines(editor).filter({ hasText: words }).first();
const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key);
};
const undoTo = (page: Page, looks: () => Promise<unknown>, before: unknown) =>
  expect(async () => {
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(looks, { timeout: 500 }).toEqual(before);
  }).toPass();

test("Backspace in the first line inside a block joins that block", async ({
  page,
}) => {
  const editor = await openNote(page, nested());
  const before = await outline(editor);
  await placeCaret(line(editor, "Soil"), 0);
  await press(page, "Backspace");
  await page.keyboard.type("!");
  await expectOutline(editor, ["Things to buy!Soil", "  Pots", "Call Sam"]);
  await expect(saveStatus(page)).toContainText("Saved");
  await undoTo(page, () => outline(editor), before);
});

test("Backspace and Delete next to a table leave the table alone", async ({
  page,
}) => {
  const editor = await openNote(page, [text("Above"), table(), text("Below")]);
  await placeCaret(line(editor, "Below"), 0);
  await press(page, "Backspace", "Backspace", "Backspace");
  await page.keyboard.type("!");
  await placeCaret(line(editor, "Above"));
  await press(page, "Delete");
  await page.keyboard.type("!");
  await expectOutline(editor, ["Above!", "!Below"]);
  await expect(editor.getByRole("cell")).toHaveText(["one", "two"]);
});

test("Backspace in an empty line goes back into the table or code above", async ({
  page,
}) => {
  const editor = await openNote(page, [
    table(),
    text(""),
    text("Between"),
    code(),
    text(""),
    text("Last"),
  ]);
  const count = await lines(editor).count();
  const empty = async (before: string) =>
    lines(editor).nth(
      (await lines(editor).allTextContents()).indexOf(before) - 1,
    );
  await placeCaret(await empty("Last"));
  await press(page, "Backspace");
  await page.keyboard.type("!");
  await expect(editor.locator("pre")).toContainText("let b!");
  await placeCaret(await empty("Between"));
  await press(page, "Backspace");
  await page.keyboard.type("!");
  await expect(editor.getByRole("cell")).toHaveText(["one", "two!"]);
  await expect(lines(editor)).toHaveCount(count - 2);
});

test("Backspace below a divider takes one thing at a time", async ({
  page,
}) => {
  const editor = await openNote(page, [
    text("Above"),
    block("divider"),
    text("Below"),
  ]);
  const divider = editor.getByRole("separator");
  await placeCaret(line(editor, "Below"), 0);
  // It selects the divider, removes it, and joins the lines.
  await press(page, "Backspace");
  await expect(divider).toHaveCount(1);
  await press(page, "Backspace");
  await expect(divider).toHaveCount(0);
  await expectOutline(editor, ["Above", "Below"]);
  await press(page, "Backspace");
  await page.keyboard.type("!");
  await expectOutline(editor, ["Above!Below"]);
});

test("Enter over text in two blocks removes it and starts a line", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "Selects with a mouse");
  const editor = await openNote(page, [
    text("Keep"),
    text("First"),
    text("Second"),
  ]);
  const before = await outline(editor);
  await selectLines(line(editor, "First"), line(editor, "Second"));
  await press(page, "Enter");
  await page.keyboard.type("!");
  await expectOutline(editor, ["Keep", "", "!"]);
  await undoTo(page, () => outline(editor), before);
});

test("Tab moves the selected lines of code, and Shift+Tab moves them back", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "Selects with a mouse");
  const editor = await openNote(page, [code()]);
  const written = () =>
    editor.locator("pre code").evaluate((element) => element.textContent);
  await expect.poll(written).toBe("let a\nlet b");
  await selectLines(editor.locator("pre code"));
  await press(page, "Tab");
  await expect.poll(written).toBe("\tlet a\n\tlet b");
  await press(page, "Shift+Tab");
  await expect.poll(written).toBe("let a\nlet b");
});

test("code that becomes text keeps its lines, and undo brings back its language", async ({
  page,
}) => {
  const editor = await openNote(page, [text("Above"), code()]);
  const language = editor.getByRole("combobox", { name: "Code language" });
  await expect(language).toContainText("typescript");
  await placeCaret(editor.locator("pre code"), 0);
  await press(page, "Backspace");
  await expect(editor.locator("pre")).toHaveCount(0);
  await expect
    .poll(async () => (await lines(editor).last().innerText()).trim())
    .toBe("let a\nlet b");
  await undoTo(page, () => editor.locator("pre").count(), 1);
  await expect(editor.locator("pre")).toContainText("let a\nlet b");
  await expect(language).toContainText("typescript");
});

test.describe("a selected block", () => {
  test.skip(({ isMobile }) => isMobile, "Selects with a mouse or with Escape");

  test("isn't replaced by a letter, and Enter goes into its text", async ({
    page,
  }) => {
    const editor = await openNote(page, nested());
    const [, ...rest] = await outline(editor);
    await placeCaret(line(editor, "Things"), 3);
    await press(page, "Escape", "a", "Shift+Enter", "Enter");
    await expect.poll(() => caretLine(editor)).toBe("Things to buy");
    await page.keyboard.type("!");
    await expectOutline(editor, ["Things to buy!", ...rest]);
  });

  test("isn't replaced by a letter next to other selected blocks", async ({
    page,
  }) => {
    const editor = await openNote(page, nested());
    const before = await outline(editor);
    await selectBlocks(line(editor, "Things"), line(editor, "Call"));
    await expect.poll(() => copied(editor)).toContain("Pots");
    await press(page, "a", "Shift+Enter", "Enter");
    await page.keyboard.type("!");
    await expectOutline(editor, [...before.slice(0, -1), "Call Sam!"]);
  });

  for (const [name, start] of [
    ["divider", () => block("divider")],
    ["card", card],
  ] as const)
    test(`stays when somebody clicks a ${name} and types`, async ({ page }) => {
      const editor = await openNote(page, [
        text("Above"),
        start(),
        text("Below"),
      ]);
      const target = editor.getByRole(
        name === "divider" ? "separator" : "article",
      );
      await expect(target).toBeVisible();
      // A divider is one pixel tall, and its block takes the click.
      const box = await target.boundingBox();
      if (!box) throw new Error("The block is not on screen");
      await page.mouse.click(box.x + 12, box.y + Math.min(12, box.height / 2));
      await settle(page);
      await page.keyboard.press("a");
      await settle(page);
      await expect(target).toHaveCount(1);
      await expectOutline(editor, ["Above", "Below"]);
      await press(page, "Enter");
      await page.keyboard.type("Next");
      await expectOutline(editor, ["Above", "Next", "Below"]);
      await expect(target).toHaveCount(1);
    });

  test("is not the same as a selected mention, which a letter replaces", async ({
    page,
  }) => {
    const { documentId } = await createNote(page, "Balcony");
    const editor = await openNote(page, [
      block("paragraph", [
        words("See "),
        mention({ documentId }),
        words(" first"),
      ]),
    ]);
    const only = lines(editor);
    await expect(only).toContainText("Balcony");
    await placeCaret(only, 4);
    await press(page, "Shift+ArrowRight");
    await page.keyboard.type("it");
    await expectOutline(editor, ["See it first"]);
  });
});

test.describe("a note with only a divider and a card", () => {
  const start = () => [block("divider"), card()];

  test("gets a new line at its end from a letter or Enter", async ({
    page,
  }) => {
    for (const keys of [["a"], ["Enter", "a"]]) {
      const editor = await openNote(page, start());
      const article = editor.getByRole("article");
      await expect(article).toBeVisible();
      await editor.focus();
      await press(page, ...keys);
      await expectOutline(editor, ["a"]);
      await expect(editor.getByRole("separator")).toHaveCount(1);
      const [above, below] = [
        await article.boundingBox(),
        await lines(editor).boundingBox(),
      ];
      expect(below?.y).toBeGreaterThan(above?.y ?? Number.POSITIVE_INFINITY);
    }
  });

  test("can be continued by a click below it, once or twice", async ({
    isMobile,
    page,
  }) => {
    test.skip(isMobile, "Clicks with a mouse");
    for (const clicks of [1, 2]) {
      const editor = await openNote(page, start());
      const article = editor.getByRole("article");
      await expect(article).toBeVisible();
      for (let click = 0; click < clicks; click++) {
        const box = await article.boundingBox();
        if (!box) throw new Error("The card is not on screen");
        await page.mouse.click(box.x + 60, box.y + box.height + 40);
        // Two clicks in one place, but not a double click.
        await page.waitForTimeout(600);
      }
      await page.keyboard.type("Next");
      await expectOutline(editor, ["Next"]);
      await expect(article).toHaveCount(1);
      await expect(editor.getByRole("separator")).toHaveCount(1);
    }
  });
});
