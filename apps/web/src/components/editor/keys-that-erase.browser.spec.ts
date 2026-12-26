import type { DocumentBlock } from "@acme/document";
import type { Page } from "@playwright/test";
import { openPageWith } from "~/testing/browser/document-page";
import { expect, expectSaved, test } from "~/testing/browser/fixtures";

const line = (
  id: string,
  content = id,
  children?: DocumentBlock[],
): DocumentBlock => ({
  content,
  id,
  type: "paragraph",
  ...(children ? { children } : {}),
});
const divider: DocumentBlock = { id: "divider", type: "divider" };
const code: DocumentBlock = {
  content: "let a\nlet b",
  id: "code",
  props: { language: "typescript" },
  type: "codeBlock",
};
const table: DocumentBlock = {
  content: {
    rows: [
      {
        cells: [
          { content: "one", type: "tableCell" },
          { content: "two", type: "tableCell" },
        ],
      },
    ],
    type: "tableContent",
  },
  id: "table",
  type: "table",
};
const nested = [
  line("alpha", "alpha", [line("child"), line("two")]),
  line("beta"),
];

const undoTo = (
  page: Page,
  note: Awaited<ReturnType<typeof openPageWith>>,
  before: string[],
) =>
  expect(async () => {
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => note.outline(), { timeout: 500 }).toEqual(before);
  }).toPass();

type Place = readonly [block: string, offset: number];
/** Each case ends with a "!", which shows where the cursor is. */
const cases: {
  name: string;
  blocks: DocumentBlock[];
  from: Place;
  to?: Place;
  keys: string[];
  after: string[];
}[] = [
  {
    after: ["paragraph: alpha!child", "  paragraph: two", "paragraph: beta"],
    blocks: nested,
    from: ["child", 0],
    keys: ["Backspace"],
    name: "Backspace in the first line inside a block joins that block",
  },
  {
    after: ["table: onetwo", "paragraph: !below"],
    blocks: [table, line("below")],
    from: ["below", 0],
    keys: ["Backspace", "Backspace", "Backspace"],
    name: "Backspace below a table leaves the table alone",
  },
  {
    after: ["paragraph: al", "paragraph: !ta"],
    blocks: [line("alpha"), line("beta")],
    from: ["alpha", 2],
    keys: ["Enter"],
    name: "Enter over text in two blocks removes it and starts a line",
    to: ["beta", 2],
  },
  {
    after: ["paragraph: above!below"],
    blocks: [line("above"), divider, line("below")],
    from: ["below", 0],
    // It selects the divider, removes it, and joins the lines.
    keys: ["Backspace", "Backspace", "Backspace"],
    name: "Backspace below a divider takes one thing at a time",
  },
  {
    after: ["table: onetwo!", "paragraph: next"],
    blocks: [table, line("empty", ""), line("next")],
    from: ["empty", 0],
    keys: ["Backspace"],
    name: "Backspace in an empty line below a table goes into the table",
  },
  {
    after: ["codeBlock: let a\nlet b!", "paragraph: next"],
    blocks: [code, line("empty", ""), line("next")],
    from: ["empty", 0],
    keys: ["Backspace"],
    name: "Backspace in an empty line below code goes into the code",
  },
  {
    after: ["paragraph: above!", "table: onetwo"],
    blocks: [line("above"), table],
    from: ["above", 5],
    keys: ["Delete"],
    name: "Delete above a table leaves the table alone",
  },
];

for (const { after, blocks, from, keys, name, to } of cases)
  test(name, async ({ page }) => {
    const note = await openPageWith(page, blocks);
    const before = await note.outline();
    await note.selectText(from, to);
    for (const key of keys) await page.keyboard.press(key);
    await page.keyboard.type("!");
    await expect.poll(() => note.outline()).toEqual(after);
    await expectSaved(page);
    await undoTo(page, note, before);
  });

test("a letter and a line break leave a selected block as it is", async ({
  page,
}) => {
  const note = await openPageWith(page, nested);
  const before = await note.outline();
  await note.selectText(["alpha", 2]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("a");
  await page.keyboard.press("Shift+Enter");
  // Enter goes back into its text.
  await page.keyboard.press("Enter");
  await page.keyboard.type("!");
  await expect
    .poll(() => note.outline())
    .toEqual(["paragraph: alpha!", ...before.slice(1)]);
  await expectSaved(page);
});

test("a letter and a line break leave several selected blocks as they are", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "Selects with a mouse");
  const note = await openPageWith(page, nested);
  const before = await note.outline();
  await note.selectBlocks("alpha", "beta");
  await page.keyboard.press("a");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("!");
  await expect
    .poll(() => note.outline())
    .toEqual([...before.slice(0, -1), "paragraph: beta!"]);
  await expectSaved(page);
});

test("Backspace in an empty line below a divider selects the divider", async ({
  page,
}) => {
  const note = await openPageWith(page, [
    line("above"),
    divider,
    line("empty", ""),
    line("next"),
  ]);
  const before = await note.outline();
  await note.selectText(["empty", 0]);
  await page.keyboard.press("Backspace");
  await expect
    .poll(() => note.outline())
    .toEqual(["paragraph: above", "divider: ", "paragraph: next"]);
  await undoTo(page, note, before);
});

test("Tab moves the selected lines of code, and Shift+Tab moves them back", async ({
  page,
}) => {
  const note = await openPageWith(page, [code]);
  const before = await note.outline();
  await note.selectText(["code", 1], ["code", 8]);
  await page.keyboard.press("Tab");
  await expect
    .poll(() => note.outline())
    .toEqual(["codeBlock: \tlet a\n\tlet b"]);
  await page.keyboard.press("Shift+Tab");
  await expect.poll(() => note.outline()).toEqual(before);
});

test("code that becomes text keeps its lines, and undo brings back its language", async ({
  page,
}) => {
  const note = await openPageWith(page, [line("above"), code]);
  const before = await note.outline();
  const language = page
    .getByRole("combobox", { name: "Code language" })
    .locator('[data-slot="select-value"]');
  const name = await language.innerText();
  expect(name).toMatch(/typescript/i);
  await note.selectText(["code", 0]);
  await page.keyboard.press("Backspace");
  await expect
    .poll(() => note.outline())
    .toEqual(["paragraph: above", "paragraph: let a\nlet b"]);
  const text = note.body("code");
  expect((await text.innerText()).trim().split("\n")).toEqual([
    "let a",
    "let b",
  ]);
  await expectSaved(page);
  await undoTo(page, note, before);
  await expect(language).toHaveText(name);
});
