// @vitest-environment jsdom

import { openReplica } from "@acme/better-editor/engine/collaboration";
import { toggleTextMark } from "@acme/better-editor/engine/commands";
import { compileExtensions } from "@acme/better-editor/engine/compile";
import {
  blockAt,
  identityExtension,
} from "@acme/better-editor/engine/identity";
import { captureLink } from "@acme/better-editor/engine/links";
import { fromTiptapDocument } from "@acme/better-editor/serialization/tiptap";
import { parseBlock } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { Editor } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { expect, test } from "vitest";
import { convertReference } from "./references";

const p = (id: string, text = id) =>
  parseBlock({ content: text, id, type: "paragraph" });
function setup(blocks = [p("a", "abcdef"), p("b")]) {
  let n = 0;
  const createId = () => `fresh-${++n}`;
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      ...compileExtensions(journlDocument),
      openReplica({ blocks: blocks, definition: journlDocument }).extension,
      identityExtension(createId),
    ],
  });
  return {
    blocks: () => fromTiptapDocument(journlDocument, editor.state.doc),
    createId,
    editor,
  };
}

test("inline reference conversions preserve surrounding writing, children, and target meaning", () => {
  const props = {
    blockId: "target-block",
    documentId: "target-doc",
    label: "Alias",
    resolutionToken: "",
    targetKind: "document",
    url: "/pages/target#block=target-block",
    version: 1,
  } as const;
  const { editor, createId, blocks } = setup([
    parseBlock({
      children: [p("child")],
      content: ["Before ", { props, type: "contentReference" }, " after"],
      id: "source",
      type: "paragraph",
    }),
  ]);
  try {
    let pos = 0;
    editor.state.doc.descendants((node, at) => {
      if (node.type.name === "contentReference") pos = at;
    });
    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)),
    );
    const card = convertReference(editor.state, "referenceCard", createId);
    if (!card) throw new Error("Missing conversion");
    editor.view.dispatch(card);
    expect(editor.state.doc.textContent).toContain("Before ");
    expect(editor.state.doc.textContent).toContain(" after");
    expect(blocks().find((block) => block.id === "source")).toMatchObject({
      children: [{ id: "child" }],
      props,
      type: "referenceCard",
    });
    const link = convertReference(editor.state, "link", createId);
    if (!link) throw new Error("Missing link conversion");
    editor.view.dispatch(link);
    const source = blockAt(editor.state.doc, "source");
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(
          editor.state.doc,
          source.pos + 2,
          source.pos + 2 + props.label.length,
        ),
      ),
    );
    expect(captureLink(editor.state)).toMatchObject({
      href: props.url,
      label: "Alias",
    });
  } finally {
    editor.destroy();
  }
});

test("formatting across a reference styles only text and preserves the complete target", () => {
  const props = {
    blockId: "target",
    documentId: "doc",
    label: "Target",
    resolutionToken: "",
    targetKind: "document",
    url: "/pages/doc",
    version: 1,
  } as const;
  const { editor, blocks } = setup([
    parseBlock({
      content: ["Before ", { props, type: "contentReference" }, " after"],
      id: "a",
      type: "paragraph",
    }),
  ]);
  try {
    const end =
      (editor.state.doc.firstChild?.firstChild?.content.size ?? 0) + 2;
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, 2, end),
      ),
    );
    const transaction = toggleTextMark(editor.state, "bold");
    if (!transaction) throw new Error("Missing formatting transaction");
    editor.view.dispatch(transaction);
    expect(JSON.stringify(blocks())).toContain('"bold":true');
    const content = blocks()[0]?.content;
    expect(
      Array.isArray(content) &&
        content.find(
          (item) =>
            typeof item === "object" && item.type === "contentReference",
        ),
    ).toEqual({ props, type: "contentReference" });
  } finally {
    editor.destroy();
  }
});

test("selected reference wrappers share conversions and external links cannot become document embeds", () => {
  const { editor, blocks } = setup([
    parseBlock({
      id: "reference",
      props: {
        blockId: "",
        documentId: "",
        label: "Example",
        resolutionToken: "",
        targetKind: "external",
        url: "https://example.com",
        version: 1,
      },
      type: "referenceCard",
    }),
  ]);
  try {
    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 0)),
    );
    expect(
      convertReference(editor.state, "contentEmbed", () => "new"),
    ).toBeNull();
    const tr = convertReference(editor.state, "link", () => "new");
    expect(tr).not.toBeNull();
    if (tr) editor.view.dispatch(tr);
    expect(blocks()[0]).toMatchObject({
      content: [{ href: "https://example.com", type: "link" }],
      id: "reference",
      type: "paragraph",
    });
  } finally {
    editor.destroy();
  }
});

test("a reference in a table cannot be promoted out of its cell", () => {
  const { editor } = setup([
    parseBlock({
      content: {
        rows: [
          {
            cells: [
              {
                content: [
                  {
                    props: {
                      blockId: "",
                      documentId: "source",
                      label: "Source",
                      resolutionToken: "",
                      targetKind: "document",
                      url: "/pages/source",
                      version: 1,
                    },
                    type: "contentReference",
                  },
                ],
                type: "tableCell",
              },
            ],
          },
        ],
        type: "tableContent",
      },
      id: "table",
      type: "table",
    }),
  ]);
  try {
    let pos = -1;
    editor.state.doc.descendants((node, offset) => {
      if (node.type.name === "contentReference") pos = offset;
    });
    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)),
    );
    expect(
      convertReference(editor.state, "referenceCard", () => "new"),
    ).toBeNull();
    expect(
      convertReference(editor.state, "contentEmbed", () => "new"),
    ).toBeNull();
    expect(convertReference(editor.state, "link", () => "new")).not.toBeNull();
  } finally {
    editor.destroy();
  }
});
