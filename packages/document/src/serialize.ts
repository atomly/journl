import { interchange } from "@acme/better-editor/serialization/interchange";
import { journlDocument } from "./definition";
import type { DocumentBlock } from "./schema";

const formats = interchange(journlDocument);

export function documentMarkdown(
  blocks: readonly DocumentBlock[],
  options: { compactLists?: boolean } = {},
): string {
  return formats.markdown(blocks, options);
}
export function documentHtml(blocks: readonly DocumentBlock[]): string {
  return formats.html(blocks);
}
