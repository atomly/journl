import type { Page } from "@playwright/test";
import { assistantWrites, modelAnswers } from "~/testing/browser/assistant";
import {
  block,
  documentOf,
  openNote,
  pointsTo,
} from "~/testing/browser/document-writer";
import { documentApi, expect, test } from "~/testing/browser/fixtures";
import {
  lines,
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

test("nothing moves when a note is no longer available to the writer", async ({
  page,
}) => {
  const editor = await openMixedNote(page);
  await expect(editor.getByRole("article")).toContainText("example.com");
  await placeCaret(lines(editor).first());
  const id = await documentOf(page);
  // Somebody else takes the note away. The next save finds out.
  const removed = await page.request.post(documentApi.remove, {
    data: { json: { id } },
    headers: {
      "x-workspace-id": new URL(page.url()).pathname.split("/")[2] ?? "",
    },
  });
  expect(removed.ok(), await removed.text()).toBe(true);
  await page.keyboard.type("!");
  await expect(lines(editor).first()).toHaveText("A first line!");
  const expectSteady = await watchLayout(page);
  await expect(page.getByText("no longer available").first()).toBeVisible();
  await expect(
    page.getByRole("document", { name: "Document content" }),
  ).toBeVisible();
  await expectSteady();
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
