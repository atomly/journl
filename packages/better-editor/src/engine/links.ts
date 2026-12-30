import { getMarkRange } from "@tiptap/core";
import { type EditorState, NodeSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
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
  const wrapper =
    selection instanceof NodeSelection
      ? state.doc.nodeAt(selection.from)
      : null;
  const wholeText =
    wrapper?.type.name === "betterEditorBlock" &&
    wrapper.firstChild?.isTextblock;
  if (wrapper?.type.name === "betterEditorBlock" && !wholeText) return null;
  const from = wholeText ? selection.from + 2 : (range?.from ?? selection.from);
  const to = wholeText
    ? from + (wrapper?.firstChild?.content.size ?? 0)
    : (range?.to ?? selection.to);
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
