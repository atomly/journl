import type { TableContent } from "../spec/reader";
import { plainLetters } from "./merge-text";

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** One version of a table. Cells keep their IDs while people type in them. */
export type TableVersion = { ids: string[][]; content: TableContent };

/** One row or column, with the IDs and texts of its cells. */
type Line = { ids: string[]; texts: string[] };

/**
 * Whether Yjs merges two changed versions of a table right.
 *
 * It does when people type, and when they add or remove rows or columns. It
 * cannot follow a row or column that was moved, because a move writes the text
 * of one cell into another. It also gives a new row the columns that its writer
 * saw, and drops writing in a row or column that the other side removed.
 *
 * @param merged - The result of Yjs.
 */
export function mergesTable(
  base: TableVersion,
  [ours, theirs]: readonly (TableVersion | undefined)[],
  merged: TableVersion | undefined,
) {
  if (!ours || !theirs || !merged) return false;
  const [known, mine, other, result] = [base, ours, theirs, merged].map(
    textsOf,
  );
  if (!known || !mine || !other || !result) return false;
  // What only one side changed must be as that side left it.
  for (const [id, text] of result) {
    const [before, a, b] = [known.get(id), mine.get(id), other.get(id)];
    if ((a === before && text !== b) || (b === before && text !== a))
      return false;
  }
  // The same text can be in new cells, for example after an undone change.
  const isChanged = ({ content, ids }: TableVersion) =>
    !sameJson(content.rows, base.content.rows) || !sameJson(ids, base.ids);
  if (!isChanged(ours) || !isChanged(theirs)) return true;
  // Yjs matches cells by their text when it did not see how they changed. With
  // rows or columns added or removed, one cell can then stand for two.
  const isReshaped =
    !sameJson(ours.ids, base.ids) || !sameJson(theirs.ids, base.ids);
  const changedByBoth = [...known].some(
    ([id, text]) =>
      (mine.get(id) ?? text) !== text && (other.get(id) ?? text) !== text,
  );
  if (isReshaped && changedByBoth) return false;
  const [columns, otherColumns] = [ours, theirs].map((side) =>
    columnsOf(base, side),
  );
  if (!result.size || !columns || !otherColumns) return false;
  const areSame = (now: readonly number[]) =>
    sameJson(now, columnsOf(base, base));
  // A new row has the columns that its writer saw.
  if (addsRows(known, ours))
    if (!areSame(otherColumns) || replacesColumn(base, theirs)) return false;
  if (addsRows(known, theirs))
    if (!areSame(columns) || replacesColumn(base, ours)) return false;
  return [ours, theirs].every((side) => {
    for (const [id, text] of textsOf(side))
      if (text !== (known.get(id) ?? "") && !result.has(id)) return false;
    const [before, after] = [rowsOf(base), rowsOf(side)];
    return !hasMoved(before, after) && !hasMoved(flip(before), flip(after));
  });
}

const rowsOf = ({ ids, content }: TableVersion): Line[] =>
  ids.map((row, r) => ({
    ids: row,
    texts: row.map((_, c) => plainLetters(content.rows[r]?.cells[c]?.content)),
  }));

const flip = (rows: readonly Line[]): Line[] =>
  (rows[0]?.ids ?? []).map((_, c) => ({
    ids: rows.flatMap(({ ids }) => ids.slice(c, c + 1)),
    texts: rows.flatMap(({ texts }) => texts.slice(c, c + 1)),
  }));

const textsOf = (table: TableVersion) =>
  new Map(
    rowsOf(table).flatMap(({ ids, texts }) =>
      ids.map((id, c) => [id, texts[c] ?? ""] as const),
    ),
  );

const addsRows = (known: ReadonlyMap<string, string>, { ids }: TableVersion) =>
  ids.some((row) => row.every((id) => !known.has(id)));

/**
 * Whether a column can be another one now, although its cells say otherwise.
 *
 * With one column left, a row that has only new cells says nothing about it.
 * An empty cell can be one of the old column. So look for the old texts too.
 */
function replacesColumn(base: TableVersion, side: TableVersion) {
  const now = textsOf(side);
  return (
    addsRows(textsOf(base), side) &&
    flip(rowsOf(base)).some(({ ids, texts }) => {
      const held = ids.filter((id, r) => texts[r] && now.get(id) === texts[r]);
      return texts.some((text) => text !== "") && !held.length;
    })
  );
}

/**
 * Which column of before each column is now, or -1 for a new one.
 *
 * @returns Undefined if the rows disagree. Yjs then took a cell for one of
 *   another column, because they had the same text or none.
 */
function columnsOf(base: TableVersion, { ids }: TableVersion) {
  const before = new Map(
    base.ids.flatMap((row) => row.map((id, c) => [id, c] as const)),
  );
  const [first = [], ...others] = ids
    .filter((row) => row.some((id) => before.has(id)))
    .map((row) => row.map((id) => before.get(id) ?? -1));
  return others.every((row) => sameJson(row, first)) ? first : undefined;
}

/**
 * Whether a row was moved: a row now holds more of the text of another row that
 * changed too than of its own. A new row has no text of its own, so it is
 * compared with what the other row still holds.
 *
 * A wrong yes pauses the editor. A wrong no puts text into another row.
 */
function hasMoved(before: readonly Line[], after: readonly Line[]) {
  const now = new Map(
    after.flatMap(({ ids, texts }) => ids.map((id, c) => [id, texts[c]])),
  );
  const known = new Set(before.flatMap(({ ids }) => ids));
  const changed = before
    .map(({ ids, texts }) => ({ now: ids.map((id) => now.get(id)), texts }))
    .filter(
      (row) =>
        row.now.every((text) => text === undefined) ||
        row.now.some((text, c) => text !== undefined && text !== row.texts[c]),
    );
  const added = after.filter(({ ids }) => !ids.some((id) => known.has(id)));
  return [inPlace, anywhere].some((held) =>
    changed.some((row) => {
      const own = held(row.now, row.texts);
      return (
        added.some(({ texts }) => held(texts, row.texts) > own) ||
        changed.some(
          (other) => other !== row && held(row.now, other.texts) > own,
        )
      );
    }),
  );
}

type Texts = readonly (string | undefined)[];

/** How many texts of a row are still in the same place, maybe typed on. */
const inPlace = (now: Texts, texts: readonly string[]) =>
  texts.filter((text, c) => text !== "" && now[c]?.includes(text)).length;

/** How many are in any place. One person can move a row and then a column. */
const anywhere = (now: Texts, texts: readonly string[]) =>
  texts.filter((text) => text !== "" && now.includes(text)).length;
