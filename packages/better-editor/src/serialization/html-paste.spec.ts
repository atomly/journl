// @vitest-environment jsdom

import { createEditor } from "@acme/better-editor/engine/editor";
import { expect, test } from "vitest";
import { testDocument } from "../testing/contract";
import { interchange } from "./interchange";
import { decodeBlocks } from "./tiptap";

const { markdown } = interchange(testDocument);

/** The blocks that a pasted piece of HTML becomes on an empty note. */
function pastedBlocks(html: string) {
  const editor = createEditor({
    definition: testDocument,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [{ id: "p", type: "paragraph" }],
  });
  try {
    editor.commands.setTextSelection(2);
    editor.view.pasteHTML(
      html,
      Object.assign(new Event("paste"), { clipboardData: null }),
    );
    return decodeBlocks(editor.state.doc);
  } finally {
    editor.destroy();
  }
}

/** The same as Markdown, without the empty lines between blocks. */
const pasted = (html: string) =>
  markdown(pastedBlocks(html), { compactLists: true })
    .split("\n")
    .filter((line) => line.trim());

test("a list beside the items of another list goes under the item before it", () => {
  expect(
    pasted(
      "<ul><li>One</li><ol><li>Nested</li></ol><ul><li>More</li></ul><li>Two</li></ul>",
    ),
  ).toEqual(["- One", "    1. Nested", "    - More", "- Two"]);
  expect(
    pasted('<ol start="4"><ul><li>First</li></ul><li>Four</li></ol>'),
  ).toEqual(["- First", "4. Four"]);
});

test("nested lists from Google Docs and Word keep every line", () => {
  const lines = ["- Pack", "    - Tent", "        - Pegs", "- Leave"];
  const docs = (text: string) =>
    `<li dir="ltr" aria-level="1"><p dir="ltr" role="presentation"><span style="font-weight:400">${text}</span></p></li>`;
  expect(
    pasted(
      `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><ul>${docs("Pack")}<ul>${docs("Tent")}<ul>${docs("Pegs")}</ul></ul>${docs("Leave")}</ul></b>`,
    ),
  ).toEqual(lines);
  const word = (text: string) =>
    `<li class="MsoNormal" style="mso-list:l0 level1 lfo1">${text}</li>`;
  expect(
    pasted(
      `<ul type="disc">${word("Pack")}<ul type="circle">${word("Tent")}<ul type="square">${word("Pegs")}</ul></ul>${word("Leave")}</ul>`,
    ),
  ).toEqual(lines);
});

test("a list keeps its text when its HTML is not valid", () => {
  expect(pasted("<ul><ul><li>First</li></ul><li>Two</li></ul>")).toEqual([
    "- First",
    "- Two",
  ]);
  expect(pasted("<ul>Loose <strong>text</strong><li>One</li></ul>")).toEqual([
    "- Loose **text**",
    "- One",
  ]);
  expect(
    pasted("<ul><!-- Note --><div><li>One</li></div><li>Two</li></ul>"),
  ).toEqual(["- One", "- Two"]);
});

test("a picture or a video beside text is kept", () => {
  const html =
    '<p>Above</p><figure><img src="https://example.com/a.png"></figure><video src="https://example.com/b.mp4"></video>';
  const markdown = pasted(html).join("\n");
  expect(markdown).toContain("https://example.com/a.png");
  expect(markdown).toContain("https://example.com/b.mp4");
});

test("what Google Docs and Word put around the text leaves no empty lines", () => {
  const docs = (text: string) =>
    `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1">${text}</b><br class="Apple-interchange-newline">`;
  expect(pastedBlocks(docs("<p>One</p><ul><li>Two</li></ul>"))).toMatchObject([
    { content: [{ styles: {}, text: "One" }], type: "paragraph" },
    { content: [{ styles: {}, text: "Two" }], type: "bulletListItem" },
  ]);
  // An empty line in the middle was written by a person.
  expect(pastedBlocks(docs("<p>One</p><br><p>Two</p>"))).toHaveLength(3);
  expect(
    pastedBlocks(
      "<html><head><title>Note</title><style>p { margin: 0 }</style></head><body>\n<!--StartFragment--><p>One</p><p>Two</p><!--EndFragment-->\n</body></html>",
    ),
  ).toHaveLength(2);
});

test("a link or bold text around blocks stays on their text", () => {
  expect(
    pasted(
      '<a href="https://example.com/"><h2>Title</h2><p>More <em>to read</em></p></a>',
    ),
  ).toEqual([
    "## [Title](https://example.com/)",
    "[More *to read*](https://example.com/)",
  ]);
  expect(pasted("<strong><p>One</p><ul><li>Two</li></ul></strong>")).toEqual([
    "**One**",
    "- **Two**",
  ]);
});

test("bold, italic, underlined and struck text from Google Docs stays that way", () => {
  const span = (style: string, text: string) =>
    `<span style="font-size:11pt;font-weight:400;font-style:normal;text-decoration:none;${style}">${text}</span>`;
  const docs = (html: string) =>
    `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1">${html}</b>`;
  const [block] = pastedBlocks(
    docs(
      `<p>${span("", "Plain ")}${span("font-weight:700", "bold")}${span("font-style:italic", "italic")}${span("text-decoration:underline", "under")}${span("text-decoration:line-through", "struck")}${span("font-weight:700;font-style:italic", "both")}</p>`,
    ),
  );
  expect(block).toMatchObject({
    content: [
      { styles: {}, text: "Plain " },
      { styles: { bold: true }, text: "bold" },
      { styles: { italic: true }, text: "italic" },
      { styles: { underline: true }, text: "under" },
      { styles: { strike: true }, text: "struck" },
      { styles: { bold: true, italic: true }, text: "both" },
    ],
  });
  // A copied word has no paragraph around it.
  expect(pasted(docs(span("font-weight:700", "word")))).toEqual(["**word**"]);
  expect(pasted(docs(span("", "word")))).toEqual(["word"]);
  // Google Docs underlines each link.
  expect(
    pastedBlocks(
      docs(
        `<p><a href="https://example.com/" style="text-decoration:none">${span("text-decoration:underline", "link")}</a></p>`,
      ),
    ),
  ).toMatchObject([
    {
      content: [
        {
          content: [{ styles: {}, text: "link" }],
          href: "https://example.com/",
        },
      ],
    },
  ]);
});

test("formatting in another program's elements is read, and that of a whole block is not", () => {
  expect(
    pasted(
      "<p><b>bold</b> <i>italic</i> <del>gone</del> <strike>old</strike></p>",
    ),
  ).toEqual(["**bold** *italic* ~~gone~~ ~~old~~"]);
  expect(
    pasted(
      '<h2 style="font-weight:700">Title</h2><p><strong>bold<span style="font-weight:400"> not</span></strong></p>',
    ),
  ).toEqual(["## Title", "**bold** not"]);
  expect(pasted("<p><b>As shown<sup>2</sup></b></p>")).toEqual([
    "**As shown2**",
  ]);
});
