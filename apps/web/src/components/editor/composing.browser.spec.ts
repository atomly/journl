import type { DocumentBlock } from "@acme/document";
import { InputMethod, openPageWith } from "~/testing/browser/document-page";
import { expect, expectSaved, test } from "~/testing/browser/fixtures";

const line = (id: string, content = id): DocumentBlock => ({
  content,
  id,
  type: "paragraph",
});
const last: Record<string, DocumentBlock> = {
  "a card": {
    id: "last",
    props: {
      blockId: "",
      documentId: "",
      label: "Card",
      resolutionToken: "",
      targetKind: "document",
      url: "/pages/2b6fae0e-5a55-4d3c-9b8f-6f2f3a4b5c6d",
      version: 1,
    },
    type: "referenceCard",
  },
  "a divider": { id: "last", type: "divider" },
  "a line of text": line("last"),
  "a table": {
    content: {
      rows: [{ cells: [{ content: "cell", type: "tableCell" }] }],
      type: "tableContent",
    },
    id: "last",
    type: "table",
  },
};

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "Only Chromium can act as an input method in a test");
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
      test(`a letter that is taken back leaves the start of ${name} alone`, async ({
        page,
      }) => {
        const note = await openPageWith(page, [
          line("above"),
          line("here", content),
        ]);
        await note.selectText(["here", 0]);
        const input = await InputMethod.open(page);
        await input.compose("k");
        await input.compose("");
        await page.keyboard.type("!");
        await expect
          .poll(() => note.outline())
          .toEqual(["paragraph: above", `paragraph: !${content}`]);
      });

    test("the cursor in front of an unfinished word doesn't join the lines", async ({
      page,
    }) => {
      const note = await openPageWith(page, [line("above"), line("here", "")]);
      await note.selectText(["here", 0]);
      const input = await InputMethod.open(page);
      await input.compose("にほん");
      await input.compose("にほん", 0);
      await input.accept("日本");
      await expect
        .poll(() => note.outline())
        .toEqual(["paragraph: above", "paragraph: 日本"]);
      await expectSaved(page);
    });

    test("Enter and Backspace work after a word", async ({ page }) => {
      const note = await openPageWith(page, [line("above")]);
      await note.selectText(["above", 5]);
      const input = await InputMethod.open(page);
      await input.compose(" now");
      await input.accept(" now");
      await page.keyboard.press("Enter");
      await input.compose("next");
      await input.accept("next");
      await expect
        .poll(() => note.outline())
        .toEqual(["paragraph: above now", "paragraph: next"]);
      await note.selectText(["above", 0]);
      await page.keyboard.press("Backspace");
      await expect.poll(() => note.outline()).toHaveLength(2);
    });

    for (const [name, block] of Object.entries(last))
      test(`a word never replaces selected blocks that end with ${name}`, async ({
        page,
      }) => {
        const note = await openPageWith(page, [
          line("first"),
          block,
          line("below"),
        ]);
        const before = await note.outline();
        await note.selectBlocks("first", "last");
        const input = await InputMethod.open(page);
        await input.compose("k");
        await input.compose("ka");
        await input.accept("か");
        const text = name === "a line of text";
        await expect
          .poll(async () => (await note.outline()).join("\n"))
          .toContain("か");
        const after = await note.outline();
        // The word stands behind the text, or on a line of its own.
        expect(after).toHaveLength(before.length + (text ? 0 : 1));
        expect(after[0]).toBe(before[0]);
        expect(after[1]).toBe(text ? "paragraph: lastか" : before[1]);
        // Chromium can keep the first letter when the line is new.
        if (!text) expect(after[2]).toMatch(/^paragraph: k?か$/);
        expect(after.at(-1)).toBe(before.at(-1));
        await expectSaved(page);
      });
  });
