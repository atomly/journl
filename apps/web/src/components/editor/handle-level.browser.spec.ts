import type { DocumentBlock } from "@acme/document";
import { tableRow } from "@acme/document/fixtures";
import type { Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  block,
  createNote,
  documentOf,
  openNote,
  pointsTo,
  saveBlocks,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { addBlockButton, blockHandle } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

type Example = {
  block: DocumentBlock;
  /** What is drawn first in it: words, or something without text. */
  first: string | ((editor: Locator) => Locator);
  /** Where to point, if what is drawn first is a control of its own. */
  at?: (editor: Locator) => Locator;
};
type Kind = DocumentBlock["type"];

const wrapping =
  "is long enough to wrap, so that it takes two lines or more on a phone and on a computer, where there is much more room for it.";
const text = (type: Kind, first: string, props?: object): Example => ({
  block: block(type, `${first} ${wrapping}`, { props }),
  first,
});

/** At least one of every kind, so that a new kind has to be added here. */
const examples = (documentId: string): Record<Kind, Example[]> => ({
  audio: [
    {
      block: block("audio", undefined, {
        props: { url: "https://assets.example.invalid/song.mp3" },
      }),
      first: (editor) => editor.locator("audio"),
    },
  ],
  bulletListItem: [text("bulletListItem", "Bullet")],
  callout: [text("callout", "Callout")],
  checkListItem: [text("checkListItem", "Task")],
  codeBlock: [
    {
      at: (editor) => editor.locator("pre"),
      block: block("codeBlock", "const answer = 42;", {
        props: { language: "typescript" },
      }),
      first: "typescript",
    },
  ],
  contentEmbed: [
    {
      block: block("contentEmbed", undefined, {
        props: pointsTo({ documentId }),
      }),
      first: (editor) =>
        editor.locator("section").getByText("Linked page", { exact: true }),
    },
  ],
  divider: [
    {
      block: block("divider"),
      first: (editor) => editor.locator("hr"),
    },
  ],
  file: [
    {
      block: block("file", undefined, {
        props: {
          name: "plan.pdf",
          url: "https://assets.example.invalid/plan.pdf",
        },
      }),
      first: "plan.pdf",
    },
  ],
  heading: [
    ...[1, 2, 3, 4, 5, 6].map((level) =>
      text("heading", `Level ${level}`, { level }),
    ),
    text("heading", "Folding", { isToggleable: true, level: 2 }),
  ],
  image: [
    {
      block: block("image", undefined, {
        props: {
          caption: "A picture",
          previewWidth: 48,
          url: "/brand/icon-light-48.png",
        },
      }),
      first: (editor) => editor.locator("figure img"),
    },
  ],
  numberedListItem: [text("numberedListItem", "Step")],
  paragraph: [text("paragraph", "Paragraph")],
  quote: [text("quote", "Quote")],
  referenceCard: [
    {
      block: block("referenceCard", undefined, {
        props: pointsTo({ documentId }),
      }),
      first: (editor) =>
        editor.getByRole("article").getByText("Linked page", { exact: true }),
    },
  ],
  table: [
    {
      block: block("table", {
        headerRows: 1,
        rows: [tableRow("Morning", "Evening"), tableRow("Water", "Read")],
        type: "tableContent",
      }),
      first: "Morning",
    },
  ],
  tableOfContents: [
    {
      block: block("tableOfContents"),
      first: (editor) =>
        editor
          .getByRole("navigation", { name: "Table of contents" })
          .getByRole("button")
          .first(),
    },
  ],
  toggleListItem: [text("toggleListItem", "Toggle")],
  video: [
    {
      block: block("video", undefined, {
        props: { url: "https://assets.example.invalid/film.mp4" },
      }),
      first: (editor) => editor.locator("video"),
    },
  ],
});

/** Point at something with the mouse, or with a finger that opens nothing. */
async function point(target: Locator, isMobile: boolean) {
  await target.scrollIntoViewIfNeeded();
  if (!isMobile) return target.hover();
  for (const type of ["pointerdown", "pointerup"])
    await target.dispatchEvent(type, { isPrimary: true, pointerType: "touch" });
}

/** With a mouse, the handle is as tall as the block, and the plus is level. */
const levelControl = (page: Page, isMobile: boolean) =>
  isMobile ? blockHandle(page) : addBlockButton(page);

/**
 * How far the middle of the dots or the plus is from the middle of the first
 * line that is drawn, in pixels. Something without text counts as a line at its
 * top.
 */
async function offLevel(control: Locator, first: Locator) {
  const line = await first.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = element.textContent?.trim()
      ? [...range.getClientRects()].find(({ height }) => height)
      : undefined;
    const { height, top } = text ?? element.getBoundingClientRect();
    const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
    return top + (text ? height : Math.min(height, lineHeight)) / 2;
  });
  const icon = await control.locator("svg").boundingBox();
  return icon
    ? Math.abs(icon.y + icon.height / 2 - line)
    : Number.POSITIVE_INFINITY;
}

for (const place of ["page", "journal"] as const)
  for (const nested of [false, true])
    test(`the handle is level with the first line of every kind of block${nested ? " inside another" : ""} in a ${place}`, async ({
      isMobile,
      page,
    }, info) => {
      const linked = await createNote(page, "Linked page");
      const shown = Object.entries(examples(linked.documentId)).flatMap(
        ([kind, all]) => all.map((example) => ({ ...example, kind })),
      );
      const blocks = nested
        ? shown.map(({ block: inner }) =>
            block("paragraph", "Around it", { children: [inner] }),
          )
        : shown.map(({ block }) => block);
      let editor: Locator;
      if (place === "page") editor = await openNote(page, blocks);
      else {
        const year = 2411 + info.repeatEachIndex;
        const date = `${year}-0${isMobile ? 1 : 2}-0${nested ? 1 : 2}`;
        // The days belong to the workspace that is open.
        await page.goto(`${home}/journal`);
        await saveBlocks(page, await documentOf(page, date), blocks);
        await page.goto(`${home}/journal/${date}`);
        editor = page
          .locator(`[data-journal-day="${date}"]`)
          .getByRole("textbox", { exact: true, name: "Document editor" });
        await expect(editor).toBeEditable();
      }
      const control = levelControl(page, isMobile);
      for (const { at, first, kind } of shown) {
        const line =
          typeof first === "string"
            ? editor.getByText(first).first()
            : first(editor);
        await expect(line, kind).toBeVisible();
        await point(at?.(editor) ?? line, isMobile);
        await expect
          .poll(() => offLevel(control, line), { message: kind })
          .toBeLessThanOrEqual(1);
      }
    });

test("the handle is level with a table of contents that has nothing to show", async ({
  isMobile,
  page,
}) => {
  const editor = await openNote(page, [block("tableOfContents")]);
  const line = editor.getByText("Headings appear here.");
  const control = levelControl(page, isMobile);
  await point(line, isMobile);
  await expect.poll(() => offLevel(control, line)).toBeLessThanOrEqual(1);
});
