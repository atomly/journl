import {
  block,
  createNote,
  mention,
  saveBlocks,
  words,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { pageEditor } from "~/testing/browser/writing";

test('"Referenced by" names the page that links here, and leads to it', async ({
  page,
}) => {
  const target = await createNote(page, "Lisbon");
  const source = await createNote(page, "Places for the spring");
  await saveBlocks(page, source.documentId, [
    block("paragraph", [
      words("The museum is close to "),
      mention({ documentId: target.documentId }),
    ]),
  ]);
  await page.goto(target.url);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Referenced by/ }).click();
  await main
    .getByRole("link", { exact: true, name: "Places for the spring" })
    .click();
  await expect(page).toHaveURL(new RegExp(`${source.url}$`));
  await expect(pageEditor(page)).toContainText("The museum is close to");
});
