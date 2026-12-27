import type { Page } from "@playwright/test";
import { assistantWrites, modelAnswers } from "~/testing/browser/assistant";
import {
  block,
  createNote,
  documentOf,
  openNote,
  pointsTo,
  saveBlocks,
} from "~/testing/browser/document-writer";
import { documentApi, expect, test } from "~/testing/browser/fixtures";
import {
  lines,
  pageText,
  placeCaret,
  selectLines,
  watchLayout,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

/** One of each kind that has controls of its own while it can be edited. */
const openMixedNote = (page: Page) =>
  openNote(page, [
    block("paragraph", "A first line"),
    block("checkListItem", "A task"),
    block("toggleListItem", "Details", {
      children: [block("paragraph", "Under the toggle")],
    }),
    block("codeBlock", "const a = 1;", { props: { language: "typescript" } }),
    block("table", {
      rows: [
        {
          cells: ["A", "B"].map((content) => ({ content, type: "tableCell" })),
        },
      ],
      type: "tableContent",
    }),
    block("referenceCard", undefined, {
      props: pointsTo({ url: "https://example.com/" }),
    }),
    block("paragraph", "A last line"),
  ]);

/** Somebody else takes the open note away. The next save finds out. */
async function removeNote(page: Page) {
  const removed = await page.request.post(documentApi.remove, {
    data: { json: { id: await documentOf(page) } },
    headers: {
      "x-workspace-id": new URL(page.url()).pathname.split("/")[2] ?? "",
    },
  });
  expect(removed.ok(), await removed.text()).toBe(true);
}

test("nothing moves when a note is no longer available to the writer", async ({
  page,
}) => {
  const editor = await openMixedNote(page);
  await expect(editor.getByRole("article")).toContainText("example.com");
  await placeCaret(lines(editor).first());
  await removeNote(page);
  await page.keyboard.type("!");
  await expect(lines(editor).first()).toHaveText("A first line!");
  const expectSteady = await watchLayout(page);
  await expect(page.getByText("no longer available").first()).toBeVisible();
  await expect(
    page.getByRole("document", { name: "Document content" }),
  ).toBeVisible();
  await expectSteady();
});

test("an open embedded note stays as it is when the note around it locks", async ({
  page,
}) => {
  const title = `A long title that does not fit beside the buttons, not even on a wide screen, because it goes on and on ${crypto.randomUUID().slice(0, 4)}`;
  const inner = await createNote(page, title);
  await saveBlocks(page, inner.documentId, [
    block("paragraph", "Inside the other note"),
    block("referenceCard", undefined, {
      props: pointsTo({ url: "https://example.com/" }),
    }),
  ]);
  const editor = await openNote(page, [
    block("paragraph", "A first line"),
    block("contentEmbed", undefined, {
      props: pointsTo({ documentId: inner.documentId }),
    }),
  ]);
  await pageText(page)
    .getByRole("button", { exact: true, name: title })
    .click();
  // The dialog about the note hides everything behind it from roles.
  const embed = page
    .locator("section")
    .filter({ hasText: "Open source" })
    .last();
  const parts = {
    link: embed.getByText("Open source", { exact: true }),
    text: embed.getByText("Inside the other note", { exact: true }),
    title: embed.getByText(title, { exact: true }),
  };
  for (const part of Object.values(parts)) await expect(part).toBeVisible();
  // The card inside belongs to the other note, so it has no button.
  await expect(embed.getByRole("article")).toBeVisible();
  const button = embed.locator("[aria-label='Reference actions']");
  await expect(button).toBeEnabled();
  await placeCaret(lines(editor).first());
  await removeNote(page);
  const boxes = async () => ({
    link: await parts.link.boundingBox(),
    text: await parts.text.boundingBox(),
    title: await parts.title.boundingBox(),
  });
  const before = await boxes();
  await page.keyboard.type("!");
  await expect(page.getByText("no longer available").first()).toBeVisible();
  await expect(editor).toHaveCount(0);
  await expect(button).toBeDisabled();
  expect(await boxes()).toEqual(before);
});

test("nothing moves while the assistant prepares to write, or when it is stopped", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The assistant covers the note on a phone");
  await assistantWrites(page);
  const model = await modelAnswers(page);
  const editor = await openMixedNote(page);
  await expect(editor.getByRole("article")).toContainText("example.com");
  const composer = page
    .getByPlaceholder("Ask anything...")
    .filter({ visible: true });
  if (!(await composer.isVisible()))
    await page
      .getByRole("button", { exact: true, name: "Toggle Chat Sidebar" })
      .click();
  await expect(composer).toBeVisible();
  await selectLines(lines(editor).first());
  await composer.fill("Improve this");
  const expectSteady = await watchLayout(page);
  await composer.press("Enter");
  await model.next();
  await expect(page.getByRole("region", { name: "AI writing" })).toContainText(
    "Preparing…",
  );
  await expect(editor).toHaveAttribute("aria-readonly", "true");
  await page
    .getByRole("button", { exact: true, name: "Stop AI writing" })
    .click();
  await expect(editor).toBeEditable();
  await expectSteady();
});
