import { matchingLetters } from "../engine/matching-letters";
import { required } from "../engine/required";
import type { InlineContent } from "../spec/reader";
import { type Atom, atomsOf, contentOf, sameFormat } from "./merge-text";

/** The text of each block that holds text, in reading order. */
export type Texts = ReadonlyMap<string, InlineContent | undefined>;

/** A letter of the base. Two equal letters are two objects. */
type Original = { atom: Atom; home: string };

/** A letter in one version. Somebody typed it if it has no original. */
type Letter = { atom: Atom; original?: Original };

/** Where one version has the letters of the base. */
type Version = {
  letters: Map<string, Letter[]>;
  /** The block that each letter is in now. Without one, it was deleted. */
  places: Map<Original, string>;
  /** Blocks whose text went into another block: all of it, or only the end. */
  sources: Map<string, "joined" | "split">;
};

/** The blocks that one version joined with another one, or split. */
export const movedSources = (base: Texts, side: Texts) => [
  ...followText(originalsOf(base), side).sources.keys(),
];

/**
 * Merge the text of blocks that one side joined with another one, or split.
 *
 * It follows each letter of the base to where each side has it now. So it does
 * not take the text of a block for deleted because the block is gone:
 *
 * - A letter goes only if one side removed it and put it nowhere else.
 * - A letter that one side moved is where that side put it, and only there. If
 *   both moved it, the saved place wins.
 * - A typed letter stays behind the letter that it was typed behind, wherever
 *   that one is now.
 *
 * @returns The text of every block that had a part in this. The others can be
 *   merged one by one.
 */
export function mergeMovedText(versions: {
  base: Texts;
  saved: Texts;
  incoming: Texts;
}): Map<string, InlineContent> {
  const originals = originalsOf(versions.base);
  const saved = followText(originals, versions.saved);
  const incoming = followText(originals, versions.incoming);
  const involved = new Set<string>();
  for (const side of [saved, incoming])
    for (const id of side.sources.keys())
      for (const original of originals.get(id) ?? [])
        for (const { places } of [saved, incoming])
          involved.add(id).add(places.get(original) ?? id);
  keepSplitText(saved, incoming);
  keepSplitText(incoming, saved);

  const result = new Result();
  const kept = new Map<Original, Place>();
  for (const id of involved) {
    let last = result.start(id);
    for (const letter of saved.letters.get(id) ?? []) {
      const { original } = letter;
      if (original && !incoming.places.has(original)) continue;
      last = addAfter(last, {
        ...letter,
        isPutBySaved: original?.home !== id,
      });
      if (original) kept.set(original, last);
    }
  }

  for (const [id, letters] of incoming.letters) {
    if (!involved.has(id)) continue;
    // The saved side can have removed this block, and moved its letters. What
    // was typed before the first one then waits for the next one.
    let last =
      saved.letters.has(id) || !originals.has(id)
        ? result.start(id)
        : undefined;
    let waiting: Letter[] = [];
    for (const letter of letters) {
      const { original } = letter;
      if (!original) {
        if (last) last = addAfter(pastSaved(last), letter);
        else waiting.push(letter);
        continue;
      }
      const place = kept.get(original);
      if (!place?.letter) continue;
      if (!sameFormat(letter.atom.format, original.atom.format))
        place.letter = { ...place.letter, atom: letter.atom };
      const isMoved =
        id !== original.home && saved.places.get(original) === original.home;
      if (isMoved) {
        last ??= result.start(id);
        // Its block goes, so what others typed before it has to come along.
        const first = incoming.letters.has(original.home)
          ? place
          : backToSaved(place);
        moveBehind(last, first, place);
      }
      if (waiting.length) {
        let before = required(place.before);
        for (const typed of waiting) before = addAfter(before, typed);
        waiting = [];
      }
      last = place;
    }
    let end = result.start(id);
    for (const typed of waiting) end = addAfter(end, typed);
  }

  return new Map([...involved].map((id) => [id, result.textOf(id)]));
}

/**
 * Keep the text that one side put into a new block when the other side deleted
 * it. The new block can also hold the same letters by chance, if nobody else
 * split there. Then they were typed, and must stay.
 */
function keepSplitText(side: Version, other: Version) {
  for (const [id, letters] of side.letters)
    for (const letter of letters) {
      const { original } = letter;
      if (!original || original.home === id || other.places.has(original))
        continue;
      if (
        side.sources.get(original.home) !== "split" ||
        other.sources.has(original.home)
      )
        continue;
      letter.original = undefined;
      side.places.delete(original);
    }
}

const originalsOf = (base: Texts) =>
  new Map(
    [...base].map(([home, content]) => [
      home,
      atomsOf(content).map((atom): Original => ({ atom, home })),
    ]),
  );

const keysOf = (items: readonly { atom: Atom }[]) =>
  items.map(({ atom }) => atom.key);

function followText(
  originals: ReadonlyMap<string, readonly Original[]>,
  side: Texts,
): Version {
  const letters: Version["letters"] = new Map();
  const places: Version["places"] = new Map();
  const sources: Version["sources"] = new Map();
  for (const [id, content] of side) {
    const now = atomsOf(content).map((atom): Letter => ({ atom }));
    const before = originals.get(id) ?? [];
    for (const [i, j] of matchingLetters(keysOf(before), keysOf(now))) {
      const original = required(before[i]);
      required(now[j]).original = original;
      places.set(original, id);
    }
    letters.set(id, now);
  }
  const typed = new TypedText(letters);
  for (const [id, before] of originals) {
    const isGone = !side.has(id);
    // All of a block that is gone, or what is missing from its end.
    let end = before.length;
    while (end > 0 && !places.has(required(before[end - 1]))) end--;
    const taken = before.slice(end);
    // Only a split puts the end of a text into another block, a new one.
    const found = typed.find(
      taken,
      (target) => isGone || !originals.has(target),
    );
    if (!found) continue;
    for (const [original, letter] of found.pairs) {
      letter.original = original;
      places.set(original, found.target);
    }
    typed.update(found.target);
    sources.set(id, isGone ? "joined" : "split");
  }
  return { letters, places, sources };
}

/** Long enough to be rare, and short enough to outlive a few edits nearby. */
const PIECE_LENGTH = 8;

/**
 * The letters that one side added, to find text in that was taken out of a
 * block.
 *
 * Comparing two texts letter by letter is slow if they differ, and somebody can
 * replace all of a long note. So only one block is compared like that: the one
 * that shares the most pieces with the text.
 */
class TypedText {
  private readonly runs = new Map<string, Letter[][]>();
  /** The blocks that hold each piece, by the length of the pieces. */
  private readonly blocks = new Map<number, Map<string, Set<string>>>();

  constructor(private readonly letters: ReadonlyMap<string, Letter[]>) {
    for (const id of letters.keys()) this.update(id);
  }

  /** Leave out letters of a block that turned out to be from another one. */
  update(id: string) {
    const runs = typedRuns(this.letters.get(id) ?? []);
    if (runs.length) this.runs.set(id, runs);
    else this.runs.delete(id);
  }

  /** @returns The block that holds the text, and where each letter is. */
  find(taken: readonly Original[], isTarget: (id: string) => boolean) {
    if (!taken.length || !this.runs.size) return;
    const keys = keysOf(taken);
    for (const [target, runs] of this.runs) {
      if (!isTarget(target)) continue;
      const run = runs.flatMap((run) => edgesOf(run, keys))[0];
      if (run)
        return {
          pairs: taken.map((it, i) => [it, required(run[i])] as const),
          target,
        };
    }
    const target = this.closest(keys, isTarget);
    if (target === undefined) return;
    for (const run of this.runs.get(target) ?? []) {
      const pairs = partOf(taken, run);
      if (pairs.length) return { pairs, target };
    }
  }

  private closest(keys: readonly string[], isTarget: (id: string) => boolean) {
    const length = Math.min(PIECE_LENGTH, Math.ceil(keys.length / 3));
    const pieces = piecesOf(keys, length);
    const shared = new Map<string, number>();
    for (const piece of pieces)
      for (const id of this.blocksWith(piece, length))
        shared.set(id, (shared.get(id) ?? 0) + 1);
    let closest: string | undefined;
    // Other texts have some of the same words.
    let most = pieces.size / PIECE_LENGTH;
    for (const [id, count] of shared)
      if (count >= most && isTarget(id)) [closest, most] = [id, count + 1];
    return closest;
  }

  private blocksWith(piece: string, length: number) {
    let index = this.blocks.get(length);
    if (!index) {
      index = new Map();
      for (const [id, runs] of this.runs)
        for (const run of runs)
          for (const piece of piecesOf(keysOf(run), length)) {
            const blocks = index.get(piece) ?? new Set();
            index.set(piece, blocks.add(id));
          }
      this.blocks.set(length, index);
    }
    return index.get(piece) ?? [];
  }
}

function piecesOf(keys: readonly string[], length: number) {
  const pieces = new Set<string>();
  for (let i = 0; i + length <= keys.length; i++)
    pieces.add(keys.slice(i, i + length).join(""));
  return pieces;
}

/** The start or the end of a run, if it is exactly this text. */
const edgesOf = (run: readonly Letter[], keys: readonly string[]) =>
  [0, run.length - keys.length]
    .filter(
      (from) =>
        from >= 0 && keys.every((key, i) => run[from + i]?.atom.key === key),
    )
    .map((from) => run.slice(from, from + keys.length));

/**
 * The letters of a text that was taken out of a block, if `run` holds it. The
 * text can have been edited on the way, but most of it has to be there, and
 * nothing else on one side of it. Otherwise somebody typed the same letters.
 *
 * This is a guess. New text can hold most of an old line by chance. It then
 * counts as moved, and loses the letters that the other side deleted there.
 */
function partOf(taken: readonly Original[], run: readonly Letter[]) {
  const matches = matchingLetters(keysOf(taken), keysOf(run));
  const isAtEdge =
    matches[0]?.[1] === 0 || matches.at(-1)?.[1] === run.length - 1;
  return isAtEdge && matches.length * 2 > taken.length
    ? matches.map(([i, j]) => [required(taken[i]), required(run[j])] as const)
    : [];
}

/** Letters next to each other that were not in the block before. */
function typedRuns(letters: readonly Letter[]) {
  const runs: Letter[][] = [];
  letters.forEach((letter, i) => {
    if (letter.original) return;
    const isFirst = i === 0 || letters[i - 1]?.original;
    if (isFirst) runs.push([letter]);
    else runs.at(-1)?.push(letter);
  });
  return runs;
}

/** A linked list, as letters move between long texts. */
type Place = {
  /** Missing at the start of a block. */
  letter?: Letter & { isPutBySaved?: boolean };
  before?: Place;
  after?: Place;
};

class Result {
  private readonly starts = new Map<string, Place>();

  start(id: string) {
    const start = this.starts.get(id) ?? {};
    this.starts.set(id, start);
    return start;
  }

  textOf(id: string) {
    const atoms: Atom[] = [];
    for (let at = this.start(id).after; at; at = at.after)
      if (at.letter) atoms.push(at.letter.atom);
    return contentOf(atoms);
  }
}

function link(before: Place, after: Place | undefined) {
  before.after = after;
  if (after) after.before = before;
}

function addAfter(place: Place, letter: Place["letter"]) {
  const added: Place = { letter };
  link(added, place.after);
  link(place, added);
  return added;
}

/**
 * Move a letter behind `target`, with everything from `first` up to it and what
 * the saved side put behind it.
 */
function moveBehind(target: Place, first: Place, letter: Place) {
  const last = pastSaved(letter);
  // Each side put its text behind that of the other one. The saved order stays.
  for (let at = first; at !== last; at = required(at.after))
    if (at.after === target) return;
  const behind = pastSaved(target);
  if (behind === last) return;
  link(required(first.before), last.after);
  link(last, behind.after);
  link(behind, first);
}

/** The last letter that the saved side typed or moved behind this one. */
function pastSaved(place: Place) {
  let at = place;
  while (at.after?.letter?.isPutBySaved) at = at.after;
  return at;
}

function backToSaved(place: Place) {
  let at = place;
  while (at.before?.letter?.isPutBySaved) at = at.before;
  return at;
}
