import type { Page } from "@playwright/test";
import {
  block,
  createNote,
  mention,
  openNote,
  savedBlocks,
  words,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { expectOutline, leadsTo, saveStatus } from "~/testing/browser/writing";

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
  const website = {
    content: [words("The website")],
    href: "https://example.com/",
    type: "link" as const,
  };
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
    block("paragraph", [website]),
  ]);
  const chip = editor.locator("a").filter({ hasText: title });
  await chip.click();
  await openActions(page);
  await expect(choices(page)).toHaveText(["Link", "Card", "Embedded content"]);
  await choices(page).filter({ hasText: "Card" }).click();
  const card = editor.getByRole("article", { name: `${title} reference card` });
  await expect(card).toBeVisible();
  const around = ["Before ", "  Under it", " after", "The website"];
  await expectOutline(editor, around);
  await expect(editor.locator("strong")).toHaveText(["Before", "after"]);
  // The card is between the two halves of the line.
  await expect
    .poll(async () => (await savedBlocks(page)).map(({ type }) => type))
    .toEqual(["paragraph", "referenceCard", "paragraph", "paragraph"]);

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
  const written = ["Before ", title, "  Under it", " after"];
  await expectOutline(editor, [...written, "The website"]);

  // A link to a website has the same choices in the toolbar.
  await editor.getByRole("link", { name: "The website" }).selectText();
  await page.getByRole("button", { exact: true, name: "Display as" }).click();
  await page.getByRole("menuitem", { exact: true, name: "Card" }).click();
  await expect(editor.getByRole("article")).toBeVisible();
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  // A card at the end of a note has a line below it.
  await expectOutline(editor, [...written, ""]);
  await expect(editor.getByRole("article")).toBeVisible();
  await expect(chip).toHaveAttribute("href", leadsTo(url));
});
