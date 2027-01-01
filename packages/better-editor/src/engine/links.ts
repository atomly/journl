import { getMarkRange } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { hasBlockSelection } from "./block-selection";
import { selectedBlocks } from "./commands";
import { safeEditorUrl } from "./schema";

/** A website without its scheme, such as `example.com/seeds`. */
const WEBSITE = /^[^\s/?#:@.]+(\.[^\s/?#:@.]+)+(:\d+)?([/?#]|$)/;

/**
 * The address that someone means with what they typed, or nothing if a link
 * can't lead there.
 *
 * @example linkAddress("example.com") // "https://example.com"
 */
export function linkAddress(typed: string): string {
  const text = typed.trim();
  const address = WEBSITE.test(text) ? `https://${text}` : text;
  if (/^https?:/i.test(address) && !URL.canParse(address)) return "";
  return safeEditorUrl(address);
}

/** Capture before a toolbar or asynchronous resolver changes the selection. */
export function captureLink(state: EditorState) {
  const { selection } = state;
  // A table selection has independent ranges, not one captured inline link.
  if (selection instanceof CellSelection) return null;
  const mark = state.schema.marks.link;
  const range =
    selection.empty && mark ? getMarkRange(selection.$from, mark) : null;
  let { from, to } = range ?? selection;
  if (hasBlockSelection(state)) {
    const [block, other] = selectedBlocks(state);
    const body = block?.node.firstChild;
    if (!block || other || !body?.isTextblock) return null;
    from = block.pos + 2;
    to = from + body.content.size;
  }
  if (from === to || !selection.$from.sameParent(selection.$to)) return null;
  let href: string | undefined;
  let valid = true;
  state.doc.nodesBetween(from, to, (node) => {
    if (!node.isInline) return;
    const link = node.marks.find((mark) => mark.type.name === "link");
    if (!node.isText || !link || (href && href !== link.attrs.href))
      valid = false;
    else href = link.attrs.href;
  });
  return valid && href
    ? {
        doc: state.doc,
        from,
        href,
        label: state.doc.textBetween(from, to),
        to,
      }
    : null;
}
