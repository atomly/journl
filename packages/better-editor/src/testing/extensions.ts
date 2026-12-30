import { blockDragExtension } from "../engine/block-drag";
import { compileExtensions, compileSchema } from "../engine/compile";
import { editableExtension } from "../engine/editable";
import { listNumberingExtension } from "../engine/list-numbering";
import { meantBlockExtension } from "../engine/meant-block";
import { encodeBlocks } from "../serialization/tiptap";
import { testDocument } from "./contract";

export function testDocumentExtensions() {
  return [
    ...compileExtensions(testDocument),
    editableExtension,
    blockDragExtension,
    meantBlockExtension,
    listNumberingExtension,
  ];
}
export function testDocumentNode(
  input: readonly unknown[],
  schema = compileSchema(testDocument),
) {
  return encodeBlocks(input, schema);
}
