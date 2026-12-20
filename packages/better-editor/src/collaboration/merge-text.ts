import { required } from "../engine/required";
import type { InlineContent, TableContent } from "../spec/reader";

/**
 * Letter-by-letter merging of text that two people changed at the same time,
 * for blocks that Yjs could not merge because one side rebuilt them.
 *
 * It follows Google Docs: both people's new letters stay, every deletion
 * applies, and nobody is told. When both added words in the same place, both
 * stay side by side.
 *
 * Unlike Google Docs, it compares versions instead of replaying keystrokes, so
 * it has to guess which letters are new. A rewritten word that shares letters
 * with the old one can have those letters counted as old, and lose them if the
 * other side deleted the old text. Callers that know the typed letters, as Yjs
 * does when only one side replaced a block, should merge those instead.
 */

/** Formatting of one letter. */
type Format = { styles: Record<string, string | boolean>; href?: string };

/** One letter, or one inline atom, which is never split. */
type Atom = { key: string; format: Format; node?: Inline };

type Inline = Exclude<InlineContent, string>[number];

// Text keys are a single Unicode code point. A JSON tuple is always longer.
// Only object keys are sorted. Positions and array order remain significant.
function atomKey(type: string, props: unknown) {
  return JSON.stringify([type, props], (_key, value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value;
    return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
  });
}

function atomsOf(content: InlineContent | undefined): Atom[] {
  if (content === undefined) return [];
  if (typeof content === "string") return letters(content, { styles: {} });
  return content.flatMap((part: Inline): Atom[] => {
    if (typeof part === "string") return letters(part, { styles: {} });
    if ("text" in part) return letters(part.text, { styles: part.styles });
    if ("href" in part) {
      const inner =
        typeof part.content === "string"
          ? [{ styles: {}, text: part.content }]
          : part.content;
      return inner.flatMap((text) =>
        letters(text.text, { href: part.href, styles: text.styles }),
      );
    }
    return [
      {
        format: { styles: {} },
        key: atomKey(part.type, part.props),
        node: part,
      },
    ];
  });
}

function letters(text: string, format: Format): Atom[] {
  // Code points, so an emoji is never cut in half.
  return Array.from(text, (key) => ({ format, key }));
}

const sameFormat = (a: Format, b: Format) =>
  a.href === b.href && JSON.stringify(a.styles) === JSON.stringify(b.styles);

function contentOf(atoms: readonly Atom[]): InlineContent {
  const parts: Inline[] = [];
  for (const atom of atoms) {
    if (atom.node) {
      parts.push(atom.node);
      continue;
    }
    const { href, styles } = atom.format;
    const last = parts.at(-1);
    if (href !== undefined) {
      const text = { styles, text: atom.key, type: "text" as const };
      if (
        typeof last === "object" &&
        "href" in last &&
        last.href === href &&
        Array.isArray(last.content)
      ) {
        const previous = last.content.at(-1);
        if (previous && sameFormat({ styles: previous.styles }, { styles }))
          previous.text += atom.key;
        else last.content.push(text);
      } else parts.push({ content: [text], href, type: "link" });
      continue;
    }
    if (
      typeof last === "object" &&
      "text" in last &&
      sameFormat({ styles: last.styles }, { styles })
    )
      last.text += atom.key;
    else parts.push({ styles, text: atom.key, type: "text" });
  }
  return parts;
}

/** How `next` changed `base`: what stayed, and what was added in each gap. */
type Changes = {
  /** For each base atom, its version in `next`, or undefined if deleted. */
  kept: (Atom | undefined)[];
  /** `added[i]` was inserted before base atom `i`. The last entry is at the end. */
  added: Atom[][];
};

/** Above this many comparisons, a changed middle counts as rewritten. */
const MAX_COMPARISONS = 1_000_000;

function changes(base: readonly Atom[], next: readonly Atom[]): Changes {
  const kept: (Atom | undefined)[] = new Array(base.length).fill(undefined);
  const added: Atom[][] = Array.from({ length: base.length + 1 }, () => []);
  let start = 0;
  while (
    start < base.length &&
    start < next.length &&
    base[start]?.key === next[start]?.key
  ) {
    kept[start] = next[start];
    start++;
  }
  let endBase = base.length;
  let endNext = next.length;
  while (
    endBase > start &&
    endNext > start &&
    base[endBase - 1]?.key === next[endNext - 1]?.key
  ) {
    endBase--;
    endNext--;
    kept[endBase] = next[endNext];
  }

  const pairs = matching(base, next, start, endBase, start, endNext);
  let atNext = start;
  for (const [i, j] of [...pairs, [endBase, endNext] as const]) {
    // Everything between two matches was deleted from base or added in next.
    required(added[i]).push(...next.slice(atNext, j));
    if (i < endBase) kept[i] = next[j];
    atNext = j + 1;
  }
  return { added, kept };
}

/** A position in the base and the matching position in the next version. */
type Pair = [number, number];

/**
 * Pairs of matching positions in the changed middle, in order. Short matches
 * between larger changes are dropped, so that a rewritten word replaces the
 * old one instead of reusing a few of its letters.
 */
function matching(
  base: readonly Atom[],
  next: readonly Atom[],
  fromBase: number,
  toBase: number,
  fromNext: number,
  toNext: number,
): Pair[] {
  const n = toBase - fromBase;
  const m = toNext - fromNext;
  if (!n || !m || n * m > MAX_COMPARISONS) return [];
  // Longest common subsequence, filled from the end. One row after another.
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  const longest = (i: number, j: number) => table[i * width + j] ?? 0;
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i * width + j] =
        base[fromBase + i]?.key === next[fromNext + j]?.key
          ? longest(i + 1, j + 1) + 1
          : Math.max(longest(i + 1, j), longest(i, j + 1));
  const pairs: Pair[] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (base[fromBase + i]?.key === next[fromNext + j]?.key) {
      pairs.push([fromBase + i, fromNext + j]);
      i++;
      j++;
    } else if (longest(i + 1, j) >= longest(i, j + 1)) i++;
    else j++;
  }
  return withoutShortMatches(pairs, fromBase, toBase, fromNext, toNext);
}

/**
 * Drop runs of matches that are no longer than the changes on both sides of
 * them, as diff-match-patch's semantic cleanup does.
 */
function withoutShortMatches(
  pairs: Pair[],
  fromBase: number,
  toBase: number,
  fromNext: number,
  toNext: number,
) {
  let current = pairs;
  for (let changed = true; changed; ) {
    changed = false;
    const runs: [Pair, ...Pair[]][] = [];
    for (const pair of current) {
      const run = runs.at(-1);
      const last = run?.at(-1);
      if (run && last && pair[0] === last[0] + 1 && pair[1] === last[1] + 1)
        run.push(pair);
      else runs.push([pair]);
    }
    const kept: Pair[][] = [];
    runs.forEach((run, index) => {
      const first = run[0];
      const last = run.at(-1) ?? first;
      const before = kept.at(-1)?.at(-1) ?? [fromBase - 1, fromNext - 1];
      const after = runs[index + 1]?.[0] ?? [toBase, toNext];
      const changeBefore = Math.max(
        first[0] - before[0] - 1,
        first[1] - before[1] - 1,
      );
      const changeAfter = Math.max(
        after[0] - last[0] - 1,
        after[1] - last[1] - 1,
      );
      if (run.length <= changeBefore && run.length <= changeAfter)
        changed = true;
      else kept.push(run);
    });
    current = kept.flat();
  }
  return current;
}

function mergeAtoms(
  base: readonly Atom[],
  saved: readonly Atom[],
  incoming: readonly Atom[],
): Atom[] {
  const ours = changes(base, saved);
  const theirs = changes(base, incoming);
  const result: Atom[] = [];
  for (let i = 0; i <= base.length; i++) {
    // What arrived first comes first.
    result.push(...(ours.added[i] ?? []), ...(theirs.added[i] ?? []));
    const original = base[i];
    const mine = ours.kept[i];
    const other = theirs.kept[i];
    if (!original || !mine || !other) continue;
    // The newer formatting change wins.
    result.push(sameFormat(other.format, original.format) ? mine : other);
  }
  return result;
}

/** Text that both sides changed, merged letter by letter. */
export function mergeInline(
  base: InlineContent | undefined,
  saved: InlineContent | undefined,
  incoming: InlineContent | undefined,
): InlineContent {
  return contentOf(
    mergeAtoms(atomsOf(base), atomsOf(saved), atomsOf(incoming)),
  );
}

/**
 * Plain text that both sides changed, such as a title, merged letter by letter.
 * The saved side's new letters come first where both added text in one place.
 */
export function mergeText(base: string, saved: string, incoming: string) {
  const plain = { styles: {} };
  return mergeAtoms(
    letters(base, plain),
    letters(saved, plain),
    letters(incoming, plain),
  )
    .map((atom) => atom.key)
    .join("");
}

/**
 * Only the text that `edited` added to `base`, in order. Used when the other
 * side deleted the block: its text goes, but what was typed into it stays.
 *
 * @returns Undefined if nothing was added.
 */
export function addedInline(
  base: InlineContent | undefined,
  edited: InlineContent | undefined,
): InlineContent | undefined {
  const added = changes(atomsOf(base), atomsOf(edited)).added.flat();
  return added.length ? contentOf(added) : undefined;
}

/** Whether `content` ends with `tail`, letter for letter. */
export function endsWithInline(
  content: InlineContent | undefined,
  tail: InlineContent | undefined,
) {
  const all = atomsOf(content);
  const end = atomsOf(tail);
  if (end.length > all.length) return false;
  const offset = all.length - end.length;
  return end.every((atom, i) => all[offset + i]?.key === atom.key);
}

/** Join two pieces of text, as joining two paragraphs does. */
export function joinInline(
  first: InlineContent | undefined,
  second: InlineContent | undefined,
): InlineContent {
  return contentOf([...atomsOf(first), ...atomsOf(second)]);
}

type Row = TableContent["rows"][number];
type Cell = Row["cells"][number];

type PlainCell = InlineContent;
type RichCell = Exclude<Cell, PlainCell>;

const isPlain = (cell: Cell): cell is PlainCell =>
  typeof cell === "string" || Array.isArray(cell);

const cellProps = (cell: Cell) => (isPlain(cell) ? undefined : cell.props);

const cellText = (cell: Cell) => (isPlain(cell) ? cell : cell.content);

const withCellText = (cell: Cell, content: InlineContent): Cell =>
  isPlain(cell) ? content : { ...cell, content };

/** A row with any formatted cells must store every cell in the same format. */
function cellsOfRow(cells: Cell[]): Row["cells"] {
  if (cells.every(isPlain)) return cells;
  return cells.map(
    (cell): RichCell =>
      isPlain(cell) ? { content: cell, type: "tableCell" } : cell,
  );
}

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

const shapeOf = (table: TableContent) =>
  table.rows.map((row) => row.cells.length).join(",");

/**
 * Merge two changed versions of a table cell by cell.
 *
 * @returns Undefined if both sides changed the rows or columns.
 */
export function mergeTable(
  base: TableContent,
  saved: TableContent,
  incoming: TableContent,
): TableContent | undefined {
  const shape = shapeOf(base);
  const savedShaped = shapeOf(saved) !== shape;
  const incomingShaped = shapeOf(incoming) !== shape;
  if (savedShaped && incomingShaped) return;
  // Text edits from the side that kept the shape apply to the rows that the
  // other side left where they were.
  const target = savedShaped ? saved : incoming;
  const other = savedShaped ? incoming : saved;
  const rows = target.rows.map((row) => ({ ...row, cells: [...row.cells] }));
  const located = locateRows(base.rows, target.rows);
  base.rows.forEach((baseRow, i) => {
    const at = located.get(i);
    const otherRow = other.rows[i];
    const row = at === undefined ? undefined : rows[at];
    if (!row || !otherRow) return;
    baseRow.cells.forEach((baseCell, c) => {
      const mine = otherRow.cells[c];
      const theirs = row.cells[c];
      if (mine === undefined || theirs === undefined) return;
      if (sameJson(mine, baseCell)) return;
      if (sameJson(theirs, baseCell)) {
        row.cells[c] = mine;
        return;
      }
      const text = savedShaped
        ? mergeInline(cellText(baseCell), cellText(theirs), cellText(mine))
        : mergeInline(cellText(baseCell), cellText(mine), cellText(theirs));
      // Typing can change the text while the other writer styles the same cell.
      const format = sameJson(cellProps(theirs), cellProps(baseCell))
        ? mine
        : theirs;
      row.cells[c] = withCellText(format, text);
    });
  });
  const pick = <T>(b: T, s: T, n: T) => (sameJson(n, b) ? s : n);
  return {
    ...target,
    columnWidths: pick(
      base.columnWidths,
      saved.columnWidths,
      incoming.columnWidths,
    ),
    headerCols: pick(base.headerCols, saved.headerCols, incoming.headerCols),
    headerRows: pick(base.headerRows, saved.headerRows, incoming.headerRows),
    rows: rows.map((row) => ({ ...row, cells: cellsOfRow(row.cells) })),
  };
}

/** Where each base row is in `next`, for rows with the same cell count. */
function locateRows(base: readonly Row[], next: readonly Row[]) {
  const located = new Map<number, number>();
  if (base.length === next.length) {
    base.forEach((row, i) => {
      if (next[i]?.cells.length === row.cells.length) located.set(i, i);
    });
    return located;
  }
  // Rows were added or removed: follow the unchanged ones.
  const keys = (rows: readonly Row[]) =>
    rows.map((row) => ({ format: { styles: {} }, key: JSON.stringify(row) }));
  const { kept } = changes(keys(base), keys(next));
  const nextKeys = next.map((row) => JSON.stringify(row));
  let from = 0;
  kept.forEach((atom, i) => {
    if (!atom) return;
    const at = nextKeys.indexOf(atom.key, from);
    if (at < 0) return;
    located.set(i, at);
    from = at + 1;
  });
  return located;
}
