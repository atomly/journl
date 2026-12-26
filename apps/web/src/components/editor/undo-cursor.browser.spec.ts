import type { Locator, Page } from "@playwright/test";
import { writeToDocument } from "~/testing/browser/document-writer";
import { expect, expectSaved, test } from "~/testing/browser/fixtures";

/** Open a new page that already says "I like tea", with the cursor after it. */
async function openTea(page: Page) {
  const response = await page.request.post("/api/trpc/pages.create", {
    data: { json: { title: "Undo" } },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { id, document_id: documentId } = (await response.json()).result.data
    .json;
  let lineId = "";
  await writeToDocument(page.request, documentId, ([empty]) => {
    if (!empty) throw new Error("A new page has one empty line");
    lineId = empty.id;
    return [
      {
        data: { content: "I like tea", type: "paragraph" },
        id: lineId,
        type: "update",
      },
    ];
  });
  await page.goto(`/pages/${id}`);
  const line = page.locator(`[data-block-id="${lineId}"] p`);
  await expect(line).toHaveText("I like tea");
  await line.click();
  await writeAtEnd(line);
  return { documentId, line, lineId };
}

/** The End key depends on the platform in WebKit. */
const writeAtEnd = (line: Locator) =>
  line.evaluate((element) => {
    window.getSelection()?.collapse(element, element.childNodes.length);
  });

test("the next word after an undo or a redo goes where the step was", async ({
  page,
}) => {
  const { line } = await openTea(page);
  await page.keyboard.type(" and a cake");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(line).toHaveText("I like tea");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(line).toHaveText("I like tea and a cake");
  await page.keyboard.type("!");
  await expect(line).toHaveText("I like tea and a cake!");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(line).toHaveText("I like tea");
  await page.keyboard.type(" now");
  await expect(line).toHaveText("I like tea now");
  await expectSaved(page);
});

test("an undo finds its place in a line that someone else changed", async ({
  page,
}) => {
  const { documentId, line, lineId } = await openTea(page);
  await page.keyboard.type(" and a cake");
  await expectSaved(page);
  await writeToDocument(page.request, documentId, () => [
    {
      data: { content: "Today I like tea and a cake", type: "paragraph" },
      id: lineId,
      type: "update",
    },
  ]);
  await expect(line).toHaveText("Today I like tea and a cake");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(line).toHaveText("Today I like tea");
  await page.keyboard.type(" now");
  await expect(line).toHaveText("Today I like tea now");
  await expectSaved(page);
});
