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

test("a link to a block opens its note at that block, and marks it", async ({
  page,
}) => {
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
  /** The line, or the block around it, has an outline for a moment. */
  const marked = () =>
    line.evaluate((element) => {
      for (
        let node: Element | null = element;
        node && node.getAttribute("role") !== "textbox";
        node = node.parentElement
      )
        if (getComputedStyle(node).outlineStyle === "solid") return true;
      return false;
    });
  await page.goto(`${note.url}#block=${target.id}`);
  await expect(line).toBeInViewport({ ratio: 1 });
  await expect.poll(marked).toBe(true);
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
  await editor.locator("a").click();
  await page
    .getByRole("dialog")
    .getByRole("link", { exact: true, name: "Open source" })
    .click();
  await expect(page).toHaveURL(new RegExp(`${note.url}#block=${target.id}$`));
  await expect(line).toBeInViewport({ ratio: 1 });
  await expect.poll(marked).toBe(true);
});
