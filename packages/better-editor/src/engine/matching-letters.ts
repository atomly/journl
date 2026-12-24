/** A position in the old text and the matching position in the new one. */
export type Match = readonly [before: number, after: number];

/**
 * Texts with more differences than this count as rewritten. Comparing them
 * would take the square of it.
 */
const MAX_DIFFERENCES = 2000;

/**
 * Find the letters that stayed when a text was edited, in order. All others
 * were deleted or added.
 *
 * Letters that a rewritten word happens to share with the old one do not count.
 *
 * @param before - One string for each letter, or for whatever is compared.
 */
export function matchingLetters(
  before: readonly string[],
  after: readonly string[],
): Match[] {
  let start = 0;
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  )
    start++;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end++;
  const middle = shortestEdit(
    before.slice(start, before.length - end),
    after.slice(start, after.length - end),
  );
  return [
    ...Array.from({ length: start }, (_, i): Match => [i, i]),
    ...middle.map(([i, j]): Match => [start + i, start + j]),
    ...Array.from(
      { length: end },
      (_, i): Match => [before.length - end + i, after.length - end + i],
    ),
  ];
}

/**
 * Myers' algorithm. Its cost grows with the number of differences, so a small
 * change in a long text is cheap.
 */
function shortestEdit(before: readonly string[], after: readonly string[]) {
  const n = before.length;
  const m = after.length;
  if (!n || !m) return [];
  const limit = Math.min(n + m, MAX_DIFFERENCES);
  // How far each diagonal `x - y` got in `before`, for each number of changes.
  const steps: Int32Array[] = [];
  let reached = new Int32Array(1);
  const at = (row: Int32Array, d: number, k: number) => row[(k + d) >> 1] ?? 0;
  /** Whether the best way to diagonal `k` adds a letter, or deletes one. */
  const adds = (row: Int32Array, d: number, k: number) =>
    k === -d || (k !== d && at(row, d - 1, k - 1) < at(row, d - 1, k + 1));

  let found = false;
  for (let d = 0; d <= limit && !found; d++) {
    const row = new Int32Array(d + 1);
    for (let k = -d; k <= d; k += 2) {
      let x = 0;
      if (d)
        x = adds(reached, d, k)
          ? at(reached, d - 1, k + 1)
          : at(reached, d - 1, k - 1) + 1;
      while (x < n && x - k < m && before[x] === after[x - k]) x++;
      row[(k + d) >> 1] = x;
      if (x >= n && x - k >= m) found = true;
    }
    steps.push(row);
    reached = row;
  }
  if (!found) return [];

  const matches: Match[] = [];
  let x = n;
  let y = m;
  for (let d = steps.length - 1; d >= 0; d--) {
    const previous = steps[d - 1];
    const k = x - y;
    let fromX = 0;
    let fromY = 0;
    if (previous) {
      const isAdded = adds(previous, d, k);
      fromX = at(previous, d - 1, isAdded ? k + 1 : k - 1);
      fromY = fromX - (isAdded ? k + 1 : k - 1);
      // After the change, letters match up to this point.
      const startX = isAdded ? fromX : fromX + 1;
      while (x > startX) matches.push([--x, --y]);
    } else while (x > 0) matches.push([--x, --y]);
    x = fromX;
    y = fromY;
  }
  return withoutShortRuns(matches.reverse(), before, after);
}

/**
 * Drop runs of matches that are no longer than the changes on both sides of
 * them, as diff-match-patch's semantic cleanup does. A rewritten word then
 * replaces the old one instead of reusing a few of its letters.
 *
 * Unlike there, as many letters around the run must have been deleted.
 * Without that, someone only added text. Dropping the run would then count its
 * letters as new, and a merge would keep them twice.
 *
 * The rest of a word also goes if a longer part next to it was replaced, such
 * as the "ed" in "nested" and "saved1".
 */
function withoutShortRuns(
  matches: Match[],
  before: readonly string[],
  after: readonly string[],
) {
  /** Whether a word goes on across the start of `match`, in both texts. */
  const isInWord = ([i, j]: Match) =>
    [before[i - 1], before[i], after[j - 1], after[j]].every(isWordLetter);
  let current = matches;
  for (let changed = true; changed; ) {
    changed = false;
    const runs: [Match, ...Match[]][] = [];
    for (const match of current) {
      const run = runs.at(-1);
      const last = run?.at(-1);
      if (run && last && match[0] === last[0] + 1 && match[1] === last[1] + 1)
        run.push(match);
      else runs.push([match]);
    }
    const kept: Match[][] = [];
    runs.forEach((run, index) => {
      const first = run[0];
      const last = run.at(-1) ?? first;
      const [lastBefore, lastAfter] = kept.at(-1)?.at(-1) ?? [-1, -1];
      const next: Match = runs[index + 1]?.[0] ?? [before.length, after.length];
      const deleted = [
        first[0] - lastBefore - 1,
        next[0] - last[0] - 1,
      ] as const;
      const added = [first[1] - lastAfter - 1, next[1] - last[1] - 1] as const;
      const { length } = run;
      const isBetweenChanges =
        length <= Math.max(deleted[0], added[0]) &&
        length <= Math.max(deleted[1], added[1]) &&
        length <= deleted[0] + deleted[1];
      const isRestOfWord =
        (length <= Math.min(deleted[0], added[0]) && isInWord(first)) ||
        (length <= Math.min(deleted[1], added[1]) &&
          isInWord([last[0] + 1, last[1] + 1]));
      if (isBetweenChanges || isRestOfWord) changed = true;
      else kept.push(run);
    });
    current = kept.flat();
  }
  return current;
}

const isWordLetter = (letter: string | undefined) =>
  letter !== undefined && /^[\p{L}\p{N}]$/u.test(letter);
