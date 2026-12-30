import type { Editor } from "@tiptap/core";
import type { Fragment, Mark, MarkType, Node } from "@tiptap/pm/model";
import {
  type EditorState,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { blockId } from "./block-id";
import { setTextMark } from "./commands";
import { findBlock } from "./identity";
import { captureLink } from "./links";
import { matchingLetters } from "./matching-letters";
import { asOneStep, stepOf } from "./undo-step";

type TextRange = { from: number; to: number };
/** Text in the form, and how it was when the form opened. */
type EditedRange = TextRange & { original: Fragment };

/** A link while someone changes it, or the words that will become one. */
export type EditedLink = {
  /** Its address. Words that are no link yet have none. */
  href?: string;
  /** Where its text is now. More than one, if it is on several lines. */
  ranges: readonly TextRange[];
  /** Its words, unless they are on several lines or have a mention in them. */
  text?: string;
};

export type LinkEditor = {
  link: () => EditedLink;
  /** Takes the link away and keeps its words. */
  remove: () => void;
  /** Changes what is given. Without an address nothing becomes a link. */
  save: (change: { href?: string; text?: string }) => void;
  /** Makes the text as it was before it became a link here. */
  takeBack: () => void;
  /** Call it when the person is done. */
  stop: () => void;
};

/**
 * Change the link that has the cursor, or make one of the selected words.
 *
 * It follows its text while other people edit the same document. One undo takes
 * back everything that it changed.
 *
 * @param onChange - Gets the link after each change, also by someone else, and
 *   nothing once the link or its words are gone.
 * @returns Nothing if there can be no link here, such as in code.
 */
export function editLink(
  editor: Editor,
  onChange: (link: EditedLink | undefined) => void,
): LinkEditor | undefined {
  const type = editor.schema.marks.link;
  const captured = captureLink(editor.state);
  const found = captured
    ? [{ from: captured.from, to: captured.to }]
    : type
      ? linkableText(editor.state, type)
      : [];
  if (!type || !found.length) return;
  let ranges = found.map(({ from, to }): EditedRange => {
    const original = editor.state.doc.slice(from, to).content;
    return { from, original, to };
  });
  /** The words that were written here, if they are not the original ones. */
  let written: string | undefined;
  // The same object for every change, so that they are one step to undo.
  const step = {};
  const read = () => readLink(editor.state.doc, type, ranges);

  const follow = ({ transaction }: { transaction: Transaction }) => {
    const { before } = transaction;
    const { doc } = editor.state;
    if (before === doc || stepOf(transaction) === step) return;
    ranges = ranges.flatMap((range) => {
      const place = followRange(before, doc, type, range);
      return place ? { ...range, ...place } : [];
    });
    onChange(ranges.length ? read() : undefined);
  };
  editor.on("transaction", follow);

  function change(tr: Transaction) {
    if (!tr.docChanged) return;
    editor.view.dispatch(asOneStep(tr, step));
    onChange(read());
  }

  return {
    link: read,
    remove() {
      if (!editor.isEditable) return;
      const { tr } = editor.state;
      for (const { from, to } of ranges) tr.removeMark(from, to, type);
      change(tr);
    },
    save({ href: address, text }) {
      const link = read();
      const href = address ?? link.href;
      if (!href || !editor.isEditable) return;
      const mark = type.create({ href });
      const { selection, tr } = editor.state;
      const [range] = ranges;
      if (range && text && link.text !== undefined && text !== link.text) {
        const { from, to } = range;
        const marks = mark.addToSet(sharedMarks(editor.state, range, type));
        tr.replaceWith(from, to, editor.schema.text(text, marks));
        const end = from + text.length;
        ranges = [{ ...range, to: end }];
        written = text;
        // Selected words stay selected.
        if (!selection.empty)
          tr.setSelection(TextSelection.create(tr.doc, from, end));
      } else
        for (const { from, to } of ranges)
          tr.doc.nodesBetween(from, to, (node, pos) => {
            if (node.isText)
              tr.addMark(
                Math.max(from, pos),
                Math.min(to, pos + node.nodeSize),
                mark,
              );
          });
      change(tr);
    },
    stop: () => void editor.off("transaction", follow),
    takeBack() {
      if (!editor.isEditable) return;
      const { selection, tr } = editor.state;
      const { text } = read();
      const [range] = ranges;
      if (range && written !== undefined && text === written) {
        const { from, original, to } = range;
        const end = from + original.size;
        tr.replaceWith(from, to, original);
        ranges = [{ ...range, to: end }];
        if (!selection.empty)
          tr.setSelection(TextSelection.create(tr.doc, from, end));
      } else
        for (const { from, original, to } of ranges) {
          tr.removeMark(from, to, type);
          // Someone else can have written here since then. Their words stay.
          if (!sameText(tr.doc.slice(from, to).content, original)) continue;
          // A part of it can have been a link before.
          original.forEach((node, offset) => {
            const mark = type.isInSet(node.marks);
            if (mark)
              tr.addMark(from + offset, from + offset + node.nodeSize, mark);
          });
        }
      written = undefined;
      change(tr);
    },
  };
}

const sameText = (a: Fragment, b: Fragment) =>
  a.size === b.size &&
  a.textBetween(0, a.size, "", "\uFFFC") ===
    b.textBetween(0, b.size, "", "\uFFFC");

/** Take away the link that has the cursor, and keep its words. */
export function removeLink(state: EditorState): Transaction | null {
  const link = captureLink(state);
  const tr = link && setTextMark(state, "link", null, link);
  return tr && asOneStep(tr);
}

/** The selected text of each line where a link can be, or the cursor. */
function linkableText({ doc, selection }: EditorState, type: MarkType) {
  const { $from, empty, from } = selection;
  if (empty)
    return $from.parent.isTextblock && $from.parent.type.allowsMarkType(type)
      ? [{ from, to: from }]
      : [];
  const found: TextRange[] = [];
  for (const { $from, $to } of selection.ranges)
    doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (!node.isTextblock || !node.type.allowsMarkType(type)) return;
      const from = Math.max($from.pos, pos + 1);
      const to = Math.min($to.pos, pos + 1 + node.content.size);
      if (from < to) found.push({ from, to });
    });
  return found;
}

function readLink(
  doc: Node,
  type: MarkType,
  ranges: readonly TextRange[],
): EditedLink {
  const addresses = new Set<string | undefined>();
  let onlyText = ranges.length === 1;
  for (const { from, to } of ranges)
    doc.nodesBetween(from, to, (node) => {
      if (node.isText) addresses.add(type.isInSet(node.marks)?.attrs.href);
      else if (node.isInline) onlyText = false;
    });
  const [range] = ranges;
  return {
    href: addresses.size === 1 ? [...addresses][0] : undefined,
    ranges,
    text: range && onlyText ? doc.textBetween(range.from, range.to) : undefined,
  };
}

/** The formatting that all of this text has, or that typing here would get. */
function sharedMarks(
  { doc, selection, storedMarks }: EditorState,
  { from, to }: TextRange,
  link: MarkType,
): readonly Mark[] {
  let shared: readonly Mark[] | undefined;
  doc.nodesBetween(from, to, ({ isText, marks }) => {
    if (isText) shared = shared?.filter((mark) => mark.isInSet(marks)) ?? marks;
  });
  return link.removeFromSet(shared ?? storedMarks ?? selection.$from.marks());
}

/**
 * Find text again after someone else changed the document. A change from
 * elsewhere replaces whole blocks, so its steps don't say where a word went.
 *
 * @returns Nothing if the text is gone, or if it was a link and no longer is.
 */
function followRange(
  before: Node,
  after: Node,
  type: MarkType,
  range: TextRange,
): TextRange | undefined {
  const block = blockAround(before, range.from);
  const moved = block && findBlock(after, blockId(block.node));
  // Its own block comes first, because that one can move to another place.
  const inBlock =
    block && moved && placeIn(partOf(block), partOf(moved), range);
  const inDocument = () =>
    placeIn({ node: before, start: 0 }, { node: after, start: 0 }, range);
  if (range.from === range.to) {
    const { from } = (inBlock ?? inDocument()).room;
    return { from, to: from };
  }
  const isLink = Boolean(readLink(before, type, [range]).href);
  const textAt = ({ kept, room }: ReturnType<typeof placeIn>) =>
    isLink
      ? kept &&
        linksIn(after, type, room).find(
          ({ from, to }) => from < kept.to && to > kept.from,
        )
      : kept;
  const found = inBlock && textAt(inBlock);
  if (found) return found;
  // It can have gone to a new block, such as with Enter in front of it.
  const elsewhere = inDocument();
  return (
    textAt(elsewhere) ??
    // Or someone wrote other words for the link.
    (isLink ? linksIn(after, type, (inBlock ?? elsewhere).room)[0] : undefined)
  );
}

type Part = { node: Node; start: number };

const partOf = ({ node, pos }: { node: Node; pos: number }): Part => ({
  node,
  start: pos + 1,
});

/** Where the letters of a range went, and between which other letters. */
function placeIn(before: Part, after: Part, { from, to }: TextRange) {
  const start = from - before.start;
  const end = to - before.start;
  const matches = matchingLetters(letters(before.node), letters(after.node));
  const inside = matches.filter(([letter]) => letter >= start && letter < end);
  const [first, last] = [inside.at(0), inside.at(-1)];
  const previous = matches.filter(([letter]) => letter < start).at(-1);
  const next = matches.find(([letter]) => letter >= end);
  return {
    kept: first &&
      last && { from: after.start + first[1], to: after.start + last[1] + 1 },
    room: {
      from: after.start + (previous ? previous[1] + 1 : 0),
      to: after.start + (next ? next[1] : after.node.content.size),
    },
  };
}

/** The links in a part of the document, each with all of its text there. */
function linksIn(doc: Node, type: MarkType, { from, to }: TextRange) {
  const links: { mark: Mark; range: TextRange }[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    const mark = node.isText && type.isInSet(node.marks);
    if (!mark) return;
    const last = links.at(-1);
    const end = Math.min(to, pos + node.nodeSize);
    if (last?.range.to === pos && last.mark.eq(mark)) last.range.to = end;
    else links.push({ mark, range: { from: Math.max(from, pos), to: end } });
  });
  return links.map(({ range }) => range);
}

function blockAround(doc: Node, pos: number) {
  const $pos = doc.resolve(pos);
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (node.type.name === "betterEditorBlock")
      return { node, pos: $pos.before(depth) };
  }
}

/** One string for each position in a node: a letter, or an edge of a node. */
function letters(part: Node): string[] {
  const found: string[] = Array.from({ length: part.content.size }, () => "/");
  part.descendants((node, pos) => {
    if (node.isText)
      for (let index = 0; index < node.nodeSize; index++)
        found[pos + index] = node.text?.[index] ?? "";
    else found[pos] = `<${node.type.name}>`;
  });
  return found;
}
