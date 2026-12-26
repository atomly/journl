import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { writeToDocument } from "~/testing/browser/document-writer";
import { expect, expectSaved, test } from "~/testing/browser/fixtures";

/** Open a new page with an empty line, the cursor in it, and maybe one below. */
async function openEmptyLine(page: Page, below?: string) {
  const response = await page.request.post("/api/trpc/pages.create", {
    data: { json: { title: "Shortcuts" } },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { id, document_id: documentId } = (await response.json()).result.data
    .json;
  if (below)
    await writeToDocument(page.request, documentId, ([empty]) => [
      {
        afterId: empty?.id ?? null,
        block: { content: below, id: randomUUID(), type: "paragraph" },
        parentId: null,
        type: "insert",
      },
    ]);
  await page.goto(`/pages/${id}`);
  const lines = page
    .getByRole("textbox", { exact: true, name: "Document editor" })
    .locator("[data-block-id]");
  await expect(lines).toHaveText(below ? ["", below] : [""]);
  await lines.first().locator("p").click();
  return lines;
}

for (const typed of ["# ", "> ", "---"])
  for (const below of ["Below", undefined])
    test(`the next word stays behind "${typed}" after Backspace brings it back${below ? "" : ", on the last line"}`, async ({
      page,
    }) => {
      const lines = await openEmptyLine(page, below);
      const others = below ? [below] : [];
      await page.keyboard.type(typed);
      // The typed text turned into a heading, a quote or a divider.
      await expect(lines.first()).not.toContainText(typed.trim());
      await page.keyboard.press("Backspace");
      await page.keyboard.type("hello");
      await expect(lines).toHaveText([`${typed}hello`, ...others]);
      await expectSaved(page);
      await expect(async () => {
        await page.keyboard.press("ControlOrMeta+z");
        await expect(lines).toHaveText(["", ...others], { timeout: 500 });
      }).toPass();
    });
