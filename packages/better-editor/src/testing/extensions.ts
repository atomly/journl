import { compileExtensions, compileSchema } from "../engine/compile";
import { listNumberingExtension } from "../engine/list-numbering";
import { encodeBlocks } from "../serialization/tiptap";
import { testDocument } from "./contract";

export function testDocumentExtensions() {
  return [...compileExtensions(testDocument), listNumberingExtension];
}
export function testDocumentNode(
  input: readonly unknown[],
  schema = compileSchema(testDocument),
) {
  return encodeBlocks(input, schema);
}
