import { defaultBlock } from "@acme/better-editor/spec/compose";
import type { BlockOf } from "@acme/better-editor/spec/types";
import { validateProps } from "@acme/better-editor/spec/validate";
import { type DocumentBlock, zBlockData } from "@acme/document";
import { journlDocument, references } from "@acme/document/definition";
import { inventoryReference, parityBlocks } from "@acme/document/fixtures";
import { expect, expectTypeOf, test } from "vitest";

test("the editor and the writer accept the same block variants", () => {
  expectTypeOf<BlockOf<typeof journlDocument>>().toExtend<DocumentBlock>();
  expect(defaultBlock(journlDocument).name).toBe("paragraph");
  expect(
    journlDocument
      .filter((d) => d.kind === "block")
      .map((d) => d.name)
      .sort(),
  ).toEqual(zBlockData.options.map((d) => d.shape.type.value).sort());
  for (const block of parityBlocks) {
    const node = journlDocument.find((d) => d.name === block.type);
    if (node?.kind !== "block") throw new Error(block.type);
    expect(validateProps<unknown>(node.props, block.props ?? {})).toEqual(
      block.props ?? {},
    );
  }
});
test("references use the strict stored props with a document-only embed", () => {
  const { resolutionToken: _, ...legacy } = inventoryReference;
  for (const node of references) {
    expect(validateProps(node.props, legacy)).toEqual(inventoryReference);
    expect(() =>
      validateProps(node.props, { ...legacy, preview: {} }),
    ).toThrow();
  }
  expect(() =>
    validateProps(references[2].props, { ...legacy, targetKind: "external" }),
  ).toThrow();
});

import { compileSchema } from "@acme/better-editor/engine/compile";
// Captured with the pre-adoption documentSchema() at 78273968.
import previous from "./legacy-editor.json";

test("the selected schema keeps the saved wrapper, node and mark attributes", () => {
  const next = compileSchema(journlDocument);

  expect(Object.keys(next.nodes).sort()).toEqual(
    Object.keys(previous.nodes).sort(),
  );
  expect(Object.keys(next.marks)).toEqual(previous.marks);
  for (const [name, node] of Object.entries(previous.nodes)) {
    expect(next.nodes[name]?.spec.attrs).toEqual(
      "attrs" in node ? node.attrs : undefined,
    );
    expect(next.nodes[name]?.spec.content).toBe(
      "content" in node ? node.content : undefined,
    );
  }
});

import {
  fromTiptapDocument,
  toTiptapDocument,
} from "@acme/better-editor/serialization/tiptap";

test("every inventory block round-trips through the selected schema", () => {
  const selected = toTiptapDocument(journlDocument, parityBlocks);
  const decoded = fromTiptapDocument(journlDocument, selected);
  expect(toTiptapDocument(journlDocument, decoded).toJSON()).toEqual(
    selected.toJSON(),
  );
});

import { interchange } from "@acme/better-editor/serialization/interchange";
import { documentHtml, documentMarkdown } from "@acme/document";
// Rendered with the pre-adoption document serializer on 1966189a.
import legacyExports from "./legacy-exports.json";

test("interchange keeps existing output and only emits safe reference links", () => {
  const output = interchange(journlDocument);
  expect(documentHtml(parityBlocks)).toBe(legacyExports.html);
  expect(documentMarkdown(parityBlocks)).toBe(legacyExports.markdown);
  const unsafe = [
    {
      id: "a",
      props: {
        ...inventoryReference,
        label: "<unsafe>",
        url: "javascript:alert(1)",
      },
      type: "referenceCard",
    },
  ];
  expect(output.html(unsafe)).toBe("<p>&lt;unsafe&gt;</p>");
  expect(output.markdown(unsafe)).not.toContain("javascript:");
});
