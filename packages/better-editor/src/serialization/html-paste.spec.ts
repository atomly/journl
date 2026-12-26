// @vitest-environment jsdom

import { createEditor } from "@acme/better-editor/engine/editor";
import { expect, test } from "vitest";
import { testDocument } from "../testing/contract";
import { interchange } from "./interchange";
import { decodeBlocks } from "./tiptap";

const { markdown } = interchange(testDocument);

/** What a pasted piece of HTML becomes, as Markdown. */
function pasted(html: string): string[] {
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
    return markdown(decodeBlocks(editor.state.doc), { compactLists: true })
      .split("\n")
      .filter((line) => line.trim());
  } finally {
    editor.destroy();
  }
}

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
