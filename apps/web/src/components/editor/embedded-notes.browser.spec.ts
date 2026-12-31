import type { Locator } from "@playwright/test";
import {
  block,
  createNote,
  openNote,
  pointsTo,
  saveBlocks,
  savedBlocks,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { leadsTo, placeCaret, saveStatus } from "~/testing/browser/writing";

test.use({ journalPagination: true });

const embed = (documentId: string) =>
  block("contentEmbed", undefined, { props: pointsTo({ documentId }) });
const unique = (title: string) => `${title} ${crypto.randomUUID().slice(0, 4)}`;

/** Open the embed of this note. The last one is the most deeply nested. */
async function expand(editor: Locator, title: string) {
  await editor.getByRole("button", { exact: true, name: title }).last().click();
}

test("an embedded note can be read in its place, but not changed there", {
  tag: "@computer",
}, async ({ page }) => {
  const title = unique("Recipe");
  const note = await createNote(page, title);
  await saveBlocks(page, note.documentId, [
    block("heading", "Soup", { children: [block("paragraph", "With leek")] }),
  ]);
  const editor = await openNote(page, [
    block("paragraph", "Mine"),
    embed(note.documentId),
  ]);
  const soup = editor.getByRole("heading", { name: "Soup" });
  await expect(soup).toHaveCount(0);
  await expand(editor, title);
  await expect(soup).toBeVisible();
  await expect(editor.getByText("With leek")).toBeVisible();
  // The note inside can only be read. A click selects the whole embed.
  await expect(editor.getByRole("textbox")).toHaveCount(0);
  await soup.click();
  await expect(soup).toBeVisible();
  await placeCaret(editor.getByText("Mine", { exact: true }));
  await page.keyboard.type(" too");
  await expect(editor.getByText("Mine too", { exact: true })).toBeVisible();
  await expect(saveStatus(page)).toContainText("Saved");
  await expect
    .poll(async () => (await savedBlocks(page)).map(({ type }) => type))
    .toEqual(["paragraph", "contentEmbed"]);
  // What the source says now shows after coming back.
  await saveBlocks(page, note.documentId, [block("paragraph", "Now a stew")]);
  await page.reload();
  await expand(editor, title);
  await expect(editor.getByText("Now a stew")).toBeVisible();
  await expect(soup).toHaveCount(0);
});

test("notes embed each other two levels deep, and never inside themselves", async ({
  page,
}) => {
  const titles = ["Second", "Third", "Fourth"].map(unique);
  const [second, third, fourth] = await Promise.all(
    titles.map((title) => createNote(page, title)),
  );
  if (!second || !third || !fourth) throw new Error("Missing notes");
  await saveBlocks(page, third.documentId, [embed(fourth.documentId)]);
  await saveBlocks(page, second.documentId, [
    embed(second.documentId),
    embed(third.documentId),
  ]);
  const editor = await openNote(page, [embed(second.documentId)]);
  const limit = editor.getByText("Open source to view this reference.");
  await expand(editor, titles[0] ?? "");
  // The note inside is the same note, so it does not open again.
  await expect(
    editor.getByRole("button", { exact: true, name: titles[0] }),
  ).toHaveCount(2);
  await expect(limit).toHaveCount(0);
  await expand(editor, titles[0] ?? "");
  await expect(limit).toHaveCount(1);
  await expand(editor, titles[1] ?? "");
  await expand(editor, titles[2] ?? "");
  await expect(limit).toHaveCount(2);
  await expect(
    editor.getByRole("link", { exact: true, name: "Open source" }).last(),
  ).toHaveAttribute("href", leadsTo(fourth.url));
});
