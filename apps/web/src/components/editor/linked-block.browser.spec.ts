import type { Locator, Page } from "@playwright/test";
import {
  block,
  createNote,
  mention,
  openNote,
  saveBlocks,
  words,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { pageEditor } from "~/testing/browser/writing";

test.use({ journalPagination: true });

/** The line, or the block around it, has an outline for a moment. */
const isMarked = (line: Locator) =>
  line.evaluate((element) => {
    for (
      let node: Element | null = element;
      node && node.getAttribute("role") !== "textbox";
      node = node.parentElement
    )
      if (getComputedStyle(node).outlineStyle === "solid") return true;
    return false;
  });

/** Enough lines to fill more than a screen. */
const filler = (name: string) =>
  Array.from({ length: 40 }, (_, index) =>
    block("paragraph", `${name} ${index + 1}`),
  );

/** Follow a mention, as somebody who reads the note. */
async function follow(page: Page, mention: Locator) {
  await mention.click();
  const card = page.getByRole("dialog");
  await card.getByRole("link", { exact: true, name: "Open source" }).click();
  // The link can lead to the same note. The card closes then too.
  await expect(card).toBeHidden();
}

test("a link to a block opens its note at that block, and marks it", {
  tag: "@computer",
}, async ({ page }) => {
  const target = block("paragraph", "The linked line");
  const note = await createNote(page, "A long note");
  await saveBlocks(page, note.documentId, [
    ...Array.from({ length: 40 }, (_, index) =>
      block("paragraph", `Line ${index + 1}`),
    ),
    target,
    ...Array.from({ length: 40 }, (_, index) =>
      block("paragraph", `Line ${index + 42}`),
    ),
  ]);
  const editor = pageEditor(page);
  const line = editor.getByText("The linked line", { exact: true });
  await page.goto(`${note.url}#block=${target.id}`);
  await expect(line).toBeInViewport({ ratio: 1 });
  await expect.poll(() => isMarked(line)).toBe(true);
  await expect(
    editor.getByText("Line 1", { exact: true }),
  ).not.toBeInViewport();

  // The same from a mention in another note.
  await openNote(page, [
    block("paragraph", [
      words("See "),
      mention({ blockId: target.id, documentId: note.documentId }),
    ]),
  ]);
  await follow(page, editor.locator("a"));
  await expect(page).toHaveURL(new RegExp(`${note.url}#block=${target.id}$`));
  await expect(line).toBeInViewport({ ratio: 1 });
  await expect.poll(() => isMarked(line)).toBe(true);
});

test("a link to a block of the open note goes there each time, also into a closed toggle", async ({
  page,
}) => {
  const near = block("paragraph", "The near line");
  const hidden = block("paragraph", "The line in a toggle");
  const note = await createNote(page, "A note with links to itself");
  await saveBlocks(page, note.documentId, [
    ...[near, hidden].map(({ id }) =>
      block("paragraph", [
        words("See "),
        mention({ blockId: id, documentId: note.documentId }),
      ]),
    ),
    ...filler("Above"),
    near,
    ...filler("Between"),
    block("toggleListItem", "Closed", {
      children: [block("toggleListItem", "Inner", { children: [hidden] })],
    }),
    ...filler("Below"),
  ]);
  const editor = pageEditor(page);
  await page.goto(note.url);
  const nearLine = editor.getByText("The near line", { exact: true });
  const hiddenLine = editor.getByText("The line in a toggle", { exact: true });
  const links = editor.locator("a");
  await expect(links).toHaveCount(2);
  // The inner one first, while its arrow still shows.
  const arrows = editor.getByRole("button", { name: "Collapse content" });
  await arrows.nth(1).click();
  await arrows.click();
  await expect(hiddenLine).toBeHidden();

  await follow(page, links.nth(1));
  await expect(hiddenLine).toBeInViewport({ ratio: 1 });
  await expect.poll(() => isMarked(hiddenLine)).toBe(true);
  await expect(page).toHaveURL(new RegExp(`#block=${hidden.id}$`));

  await follow(page, links.nth(0));
  await expect(nearLine).toBeInViewport({ ratio: 1 });
  await expect(hiddenLine).not.toBeInViewport();
  // The address stays the same this time.
  await follow(page, links.nth(0));
  await expect(nearLine).toBeInViewport({ ratio: 1 });
  await expect.poll(() => isMarked(nearLine)).toBe(true);

  // Somebody pastes a link to a block into the address bar.
  await page.evaluate((id) => {
    window.location.hash = `block=${id}`;
  }, hidden.id);
  await expect(hiddenLine).toBeInViewport({ ratio: 1 });
});
