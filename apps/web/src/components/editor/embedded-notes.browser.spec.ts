import type { Locator, Page } from "@playwright/test";
import {
  block,
  createNote,
  mention,
  openNote,
  pointsTo,
  saveBlocks,
  savedBlocks,
  words,
} from "~/testing/browser/document-writer";
import { expect, requests, test } from "~/testing/browser/fixtures";
import {
  leadsTo,
  lines,
  placeCaret,
  saveStatus,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

const embed = (documentId: string) =>
  block("contentEmbed", undefined, { props: pointsTo({ documentId }) });
const unique = (title: string) => `${title} ${crypto.randomUUID().slice(0, 4)}`;

/** Open the embed of this note. The last one is the most deeply nested. */
async function expand(editor: Locator, title: string) {
  await editor.getByRole("button", { exact: true, name: title }).last().click();
}

/** Change what the server answers for the content of embedded notes. */
async function answerEmbeds(
  page: Page,
  change: (blocks: object[]) => object[],
) {
  await page.route(requests.embeds, async (route) => {
    const response = await route.fetch();
    const answers = await response.json();
    for (const answer of [answers].flat())
      for (const item of answer.result?.data?.json?.items ?? [])
        if (item.blocks) item.blocks = change(item.blocks);
    await route.fulfill({ json: answers, response });
  });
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

test("a damaged embedded note says so in its place, and the note around it goes on", async ({
  page,
}) => {
  const title = unique("Damaged");
  const note = await createNote(page, title);
  await saveBlocks(page, note.documentId, [block("paragraph", "Unreadable")]);
  const editor = await openNote(page, [
    block("paragraph", [
      words("See "),
      mention({ documentId: note.documentId }),
    ]),
    embed(note.documentId),
  ]);
  // Two blocks with the same ID, as in a note that was stored wrong.
  await answerEmbeds(page, (blocks) => [...blocks, ...blocks]);
  await expand(editor, title);
  await expect(
    editor.getByText("Referenced content is unavailable."),
  ).toBeVisible();
  await expect(editor.getByText("Unreadable")).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(editor).toBeEditable();
  await placeCaret(lines(editor).first(), 0);
  await page.keyboard.type("Still mine. ");
  await expect(lines(editor).first()).toHaveText(`Still mine. See ${title}`);
  await expect(saveStatus(page)).toContainText("Saved");
});
