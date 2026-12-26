import { matchingLetters } from "../engine/matching-letters";
import { required } from "../engine/required";
import type { InlineContent } from "../spec/reader";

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

function changes(base: readonly Atom[], next: readonly Atom[]): Changes {
  const kept: (Atom | undefined)[] = new Array(base.length).fill(undefined);
  const added: Atom[][] = Array.from({ length: base.length + 1 }, () => []);
  const keys = (atoms: readonly Atom[]) => atoms.map(({ key }) => key);
  let from = 0;
  for (const [i, j] of matchingLetters(keys(base), keys(next))) {
    // Everything between two matches was deleted from base or added in next.
    if (j > from) required(added[i]).push(...next.slice(from, j));
    kept[i] = next[j];
    from = j + 1;
  }
  required(added[base.length]).push(...next.slice(from));
  return { added, kept };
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

/** The letters of a text, without their formatting. References count as letters. */
export const plainLetters = (content: InlineContent | undefined) =>
  atomsOf(content)
    .map(({ key }) => key)
    .join("");
