import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { writeToDocument } from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  insertTableOnNewPage,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

async function openPage(page: Page) {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  await editor.click();
  return editor;
}

/** The lines on the screen. A break that became a space gives one line less. */
const linesOf = async (text: Locator) =>
  (await text.innerText()).trim().split("\n");

const bodyOf = (page: Page, type: string) =>
  page.locator(`[data-better-editor-body="${type}"]`).first();

const saved = (page: Page) =>
  expect(page.locator("[data-save-status]")).toContainText("Saved");

/** What the `/` menu calls each block that holds text, and its type. */
const blocks = [
  ["Text", "paragraph"],
  ["Heading 2", "heading"],
  ["Quote", "quote"],
  ["Callout", "callout"],
  ["Bullet list", "bulletListItem"],
  ["Numbered list", "numberedListItem"],
  ["Checklist", "checkListItem"],
  ["Toggle list", "toggleListItem"],
] as const;

for (const [name, type] of blocks)
  test(`line breaks stay while writing goes on: ${name}`, async ({
    isMobile,
    page,
  }) => {
    test.skip(Boolean(isMobile), "A phone has no Shift+Enter");
    await openPage(page);
    await page.keyboard.type(`/${name}`);
    await page.getByRole("option", { exact: true, name }).click();
    await page.keyboard.type("one");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("two");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("three");
    const lines = ["one", "two", "three"];
    await expect.poll(() => linesOf(bodyOf(page, type))).toEqual(lines);

    await saved(page);
    await page.reload();
    await expect.poll(() => linesOf(bodyOf(page, type))).toEqual(lines);
  });

test("line breaks stay in a table cell", async ({ page }) => {
  const editor = await openPage(page);
  await insertTableOnNewPage(editor);
  const cell = editor.locator("td").first();
  const lines = () => linesOf(cell);
  await cell.click();
  await page.keyboard.type("one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("two");
  await expect.poll(lines).toEqual(["one", "two"]);

  await saved(page);
  await page.reload();
  await expect.poll(lines).toEqual(["one", "two"]);
});

test("a small edit keeps the breaks of pasted lines", async ({ page }) => {
  const editor = await openPage(page);
  await editor.evaluate((element) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "first line\nsecond line\nthird line");
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      }),
    );
  });
  const lines = () => linesOf(bodyOf(page, "paragraph"));
  await expect.poll(lines).toEqual(["first line", "second line", "third line"]);
  await page.keyboard.type("!");
  await expect
    .poll(lines)
    .toEqual(["first line", "second line", "third line!"]);

  // Backspace at the start of a line removes that break, and no other one.
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Home");
  // The editor reads the new cursor at this event, which can come later.
  await page.evaluate(() =>
    document.dispatchEvent(new Event("selectionchange")),
  );
  await page.keyboard.press("Backspace");
  await page.keyboard.type(", ");
  const joined = ["first line, second line", "third line!"];
  await expect.poll(lines).toEqual(joined);

  await saved(page);
  await page.reload();
  await expect.poll(lines).toEqual(joined);
});

test("a letter in an older note keeps the breaks of its block", async ({
  page,
}) => {
  const editor = await openPage(page);
  const id = /\/pages\/([^/]+)$/.exec(new URL(page.url()).pathname)?.[1];
  const answer = await page.request.get("/api/trpc/pages.getById", {
    headers: { "x-workspace-id": browserFixture.workspaces.owner },
    params: { input: JSON.stringify({ json: { id } }) },
  });
  const { document_id: documentId } = (await answer.json()).result.data.json;
  const types = blocks.map(([, type]) => type);
  await writeToDocument(page.request, documentId, (old) => [
    ...[...types].reverse().map((type) => ({
      afterId: null,
      block: { content: "one\ntwo\nthree", id: randomUUID(), type },
      parentId: null,
      type: "insert" as const,
    })),
    ...old.map((block) => ({ id: block.id, type: "remove" as const })),
  ]);
  await page.reload();
  await expect(editor).toBeEditable();
  const edited = ["one", "two", "three!"];
  for (const type of types) {
    const body = bodyOf(page, type);
    const { height, width } = (await body.boundingBox()) ?? {};
    if (!height || !width) throw new Error(`Missing ${type}`);
    // Right of the last line, which puts the caret at its end.
    await body.click({ position: { x: width - 20, y: height - 18 } });
    await page.keyboard.type("!");
    await expect.poll(() => linesOf(body), type).toEqual(edited);
  }
  await saved(page);
  await page.reload();
  for (const type of types)
    await expect.poll(() => linesOf(bodyOf(page, type)), type).toEqual(edited);
});
