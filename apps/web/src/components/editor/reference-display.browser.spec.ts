import type { Page } from "@playwright/test";
import {
  block,
  createNote,
  documentOf,
  mention,
  openNote,
  savedBlocks,
  words,
  writeToDocument,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  expectOutline,
  leadsTo,
  lines,
  pageEditor,
  placeCaret,
  saveStatus,
  selectLines,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

/** The ways to show a reference that its menu offers now. */
const choices = (page: Page) =>
  page
    .getByRole("menu", { exact: true, name: "Reference actions" })
    .getByRole("menuitem");

async function openActions(page: Page) {
  await page
    .getByRole("button", { exact: true, name: "Reference actions" })
    .filter({ visible: true })
    .first()
    .click();
}

async function showAs(page: Page, name: string) {
  await openActions(page);
  await choices(page).filter({ hasText: name }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
}

test("a mention turns into a card, an embed and a link, and keeps the words around it", {
  tag: "@computer",
}, async ({ page }) => {
  const title = `Shelf build ${crypto.randomUUID().slice(0, 4)}`;
  const { documentId, url } = await createNote(page, title);
  const editor = await openNote(page, [
    block(
      "paragraph",
      [
        words("Before ", { bold: true }),
        mention({ documentId }),
        words(" after", { bold: true }),
      ],
      { children: [block("paragraph", "Under it")] },
    ),
  ]);
  const chip = editor.locator("a").filter({ hasText: title });
  await chip.click();
  await openActions(page);
  await expect(choices(page)).toHaveText(["Link", "Card", "Embedded content"]);
  await choices(page).filter({ hasText: "Card" }).click();
  const card = editor.getByRole("article", { name: `${title} reference card` });
  await expect(card).toBeVisible();
  const around = ["Before ", "  Under it", " after"];
  await expectOutline(editor, around);
  await expect(editor.locator("strong")).toHaveText(["Before", "after"]);
  // The card is between the two halves of the line.
  await expect
    .poll(async () => (await savedBlocks(page)).map(({ type }) => type))
    .toEqual(["paragraph", "referenceCard", "paragraph"]);

  await showAs(page, "Embedded content");
  await expect(card).toHaveCount(0);
  const embed = editor.getByRole("button", { exact: true, name: title });
  await expect(embed).toHaveAttribute("aria-expanded", "false");
  await expectOutline(editor, around);

  await showAs(page, "Mention");
  // Only an embed and a card link to their source in the text.
  await expect(
    editor.getByRole("link", { exact: true, name: "Open source" }),
  ).toHaveCount(0);
  await expect(chip).toHaveCount(1);
  await expectOutline(editor, ["Before ", title, "  Under it", " after"]);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, ["Before ", title, "  Under it", " after"]);
  await expect(chip).toHaveAttribute("href", leadsTo(url));
});

test("a menu offers only the ways that work: in a table, and for a website", async ({
  page,
}) => {
  const { documentId } = await createNote(page, "In a table");
  const editor = await openNote(page, [
    block("paragraph", [
      words("Outside: "),
      mention({ url: "https://example.com/website" }),
    ]),
    block("table", {
      rows: [
        {
          cells: [
            { content: [mention({ documentId })], type: "tableCell" },
            { content: "Plain", type: "tableCell" },
          ],
        },
      ],
      type: "tableContent",
    }),
  ]);
  await editor.getByText("In a table").click();
  await openActions(page);
  await expect(choices(page)).toHaveText(["Link"]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await lines(editor).first().locator("a").click();
  await openActions(page);
  await expect(choices(page)).toHaveText(["Link", "Card"]);
  await choices(page).filter({ hasText: "Link" }).click();
  await expect(
    editor.getByRole("link", { name: "https://example.com/website" }),
  ).toHaveText("https://example.com/website");
});

test("the choices for a link follow the caret, and somebody else's edits", async ({
  isMobile,
  page,
}) => {
  const link = {
    content: [words("the link")],
    href: "https://example.com/followed",
    type: "link" as const,
  };
  const content = [words("Before "), link, words(" after")];
  const line = block("paragraph", content);
  const editor = await openNote(page, [line]);
  const display = page.getByRole("button", { exact: true, name: "Display as" });
  /** A phone always has the toolbar. A computer shows it for selected words. */
  const goToLink = async () => {
    await placeCaret(lines(editor).first(), "Before the".length);
    if (isMobile) return;
    await expect(page.getByRole("toolbar")).toHaveCount(0);
    await editor.getByRole("link").selectText();
  };
  await placeCaret(lines(editor).first(), 2);
  await expect(display).toHaveCount(0);
  await goToLink();
  await expect(display).toBeVisible();
  await placeCaret(lines(editor).first(), 2);
  await expect(display).toHaveCount(0);

  await goToLink();
  await display.click();
  const card = page.getByRole("menuitem", { exact: true, name: "Card" });
  await expect(card).toBeVisible();
  await writeToDocument(page.request, await documentOf(page), () => [
    {
      data: {
        content: [words("Written elsewhere. Before "), ...content.slice(1)],
        type: "paragraph",
      },
      id: line.id,
      type: "update",
    },
  ]);
  await expect(pageEditor(page)).toContainText("Written elsewhere.");
  await card.click();
  await expect(editor.getByRole("article")).toHaveCount(1);
  await expectOutline(editor, ["Written elsewhere. Before ", " after"]);
});

test("formatting a line leaves the mention in it alone", async ({ page }) => {
  const title = `Untouched ${crypto.randomUUID().slice(0, 4)}`;
  const { documentId, url } = await createNote(page, title);
  const editor = await openNote(page, [
    block(
      "paragraph",
      [words("Before "), mention({ documentId }), words(" after")],
      { children: [block("paragraph", "Under it")] },
    ),
  ]);
  await expect(editor.locator("a")).toHaveText(title);
  await selectLines(lines(editor).first());
  await page.getByRole("button", { exact: true, name: "Bold" }).click();
  await expect(editor.locator("strong").first()).toHaveText("Before");
  await expect(editor.locator("strong").last()).toHaveText("after");
  const type = page.getByRole("button", { name: "Block type" });
  await type.click();
  // Code can't hold a mention, so the menu leaves it out.
  await expect(
    page.getByRole("menuitemradio", { exact: true, name: "Quote" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitemradio", { exact: true, name: "Code" }),
  ).toHaveCount(0);
  await page
    .getByRole("menuitemradio", { exact: true, name: "Heading 2" })
    .click();
  await expect(editor.getByRole("heading", { level: 2 })).toHaveText(
    `Before ${title} after`,
  );
  await expect(editor.locator("a")).toHaveAttribute("href", leadsTo(url));
  await expectOutline(editor, [`Before ${title} after`, "  Under it"]);
});
