import { compileSchema } from "@acme/better-editor/engine/compile";
import {
  fromTiptapDocument,
  toTiptapDocument,
} from "@acme/better-editor/serialization/tiptap";
import { defaultBlock } from "@acme/better-editor/spec/compose";
import type { BlockOf } from "@acme/better-editor/spec/types";
import { validateProps } from "@acme/better-editor/spec/validate";
import {
  type DocumentBlock,
  documentHtml,
  documentMarkdown,
  zBlockData,
} from "@acme/document";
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
  const { resolutionToken: _, ...withoutToken } = inventoryReference;
  const external = { ...withoutToken, targetKind: "external" };
  expect(
    zBlockData.safeParse({ props: external, type: "contentEmbed" }).success,
  ).toBe(false);
  expect(
    zBlockData.safeParse({ props: external, type: "referenceCard" }).success,
  ).toBe(true);
  for (const node of references) {
    expect(validateProps(node.props, withoutToken)).toEqual(inventoryReference);
    expect(() =>
      validateProps(node.props, { ...withoutToken, preview: {} }),
    ).toThrow();
  }
  expect(() =>
    validateProps(references[2].props, {
      ...withoutToken,
      targetKind: "external",
    }),
  ).toThrow();
});

test("the shared table schema preserves cell spans, widths and the row encoding", () => {
  const { nodes } = compileSchema(journlDocument);
  expect(nodes.table?.spec.attrs).toMatchObject({
    columnWidths: { default: null },
    contentPresent: { default: true },
    headerCols: { default: null },
    headerRows: { default: null },
  });
  expect(nodes.tableRow?.spec.attrs).toEqual({ legacy: { default: false } });
  expect(nodes.tableCell?.spec.attrs).toMatchObject({
    colspan: { default: 1 },
    colwidth: { default: null },
    rowspan: { default: 1 },
  });
});

test("every inventory block round-trips through the selected schema", () => {
  const selected = toTiptapDocument(journlDocument, parityBlocks);
  const decoded = fromTiptapDocument(journlDocument, selected);
  expect(toTiptapDocument(journlDocument, decoded).toJSON()).toEqual(
    selected.toJSON(),
  );
});

test("interchange keeps existing output and only emits safe reference links", () => {
  const url = "https://example.invalid/reference?q=inventory#section";
  expect(documentHtml(parityBlocks)).toContain(
    `<a href="${url}">Synthetic external reference</a>`,
  );
  expect(documentMarkdown(parityBlocks)).toContain(
    `[Synthetic external reference](${url})`,
  );
  const unsafe: DocumentBlock[] = [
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
  expect(documentHtml(unsafe)).toBe("<p>&lt;unsafe&gt;</p>");
  expect(documentMarkdown(unsafe)).not.toContain("javascript:");
});
