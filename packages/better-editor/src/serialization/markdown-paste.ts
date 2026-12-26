import { Fragment, type ResolvedPos, Slice } from "@tiptap/pm/model";
import { blockDefinition, definitionOf } from "../engine/compile";
import type { IdFactory } from "../engine/identity";
import { readMarkdown } from "./markdown-read";
import { AdapterReadError, encodeBlocks } from "./tiptap";

/** Pasted plain text, read as Markdown if it has more than one line. */
export function markdownClipboard(
  text: string,
  context: ResolvedPos,
  createId: IdFactory,
): Slice {
  const schema = context.doc.type.schema;
  const { parent } = context;
  const literal = () =>
    new Slice(
      text ? Fragment.from(schema.text(text, context.marks())) : Fragment.empty,
      0,
      0,
    );
  // Single-line input, code and table cells keep their literal text semantics.
  if (
    !/[\r\n]/.test(text) ||
    (parent.isTextblock && blockDefinition(parent)?.content !== "inline")
  )
    return literal();
  const blocks = readMarkdown(definitionOf(schema), text, createId);
  try {
    return new Slice(encodeBlocks(blocks, schema).content, 0, 0);
  } catch (error) {
    if (!(error instanceof AdapterReadError)) throw error;
    // Unsupported Markdown remains editable as the original source.
    return literal();
  }
}
