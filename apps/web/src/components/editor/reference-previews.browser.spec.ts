import { randomUUID } from "node:crypto";
import { browserFixture } from "~/testing/browser/data";
import {
  documentOf,
  pointsTo,
  saveBlocks,
} from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";
import { lines, pageEditor, saveStatus } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });
test("saved external previews keep source presentation and navigation after saving and reloading", async ({
  page,
}) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  const urls = [
    "https://example.com/#section",
    "https://github.com/atomly/journl/pull/399",
    "https://missing-preview.example.invalid/no-preview",
  ];
  await saveBlocks(page, await documentOf(page), [
    { content: "Preview acceptance", id: randomUUID(), type: "paragraph" },
    ...urls.map((url) => ({
      id: randomUUID(),
      props: pointsTo({ url }),
      type: "referenceCard" as const,
    })),
  ]);
  const cards = editor.getByRole("article", { name: /reference card$/ });
  for (const reload of [false, true]) {
    if (reload) {
      // Save from this tab too, next to the cards.
      await lines(editor).first().click();
      await page.keyboard.insertText("!");
      await expect(saveStatus(page)).toContainText("Saved");
      await page.reload();
    }
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(1)).toContainText("GitHub");
    await expect(cards.nth(2).getByRole("status")).toContainText(
      "Preview unavailable",
    );
    for (const [i, url] of urls.entries())
      await expect(cards.nth(i).getByRole("link")).toHaveAttribute("href", url);
  }
});
