import {
  type BlockData,
  type DocumentBlock,
  type InlineContent,
  nodeDefinition,
  readBlock,
  type TableContent,
} from "../spec/reader";
import { walkBlocks } from "../spec/tree";
import type { DocumentDefinition } from "../spec/types";
import {
  addedInline,
  endsWithInline,
  joinInline,
  mergeInline,
} from "./merge-text";

type Content = InlineContent | TableContent | undefined;

/**
 * A block's data while it is merged. Merging can combine fields that do not fit
 * together, so `Tree.blocks` validates the result.
 */
type Draft = BlockData;

type Entry = { id: string; parent: string | null; data: Draft };

/** A block tree that is easy to look up and rearrange. */
class Tree {
  readonly entries = new Map<string, Entry>();
  private readonly lists = new Map<string | null, string[]>();

  constructor(
    blocks: readonly DocumentBlock[],
    readonly definition: DocumentDefinition,
  ) {
    walkBlocks(blocks, ({ id, children: _, ...data }, parent) => {
      this.entries.set(id, { data, id, parent });
      this.children(parent).push(id);
    });
  }

  has(id: string) {
    return this.entries.has(id);
  }

  data(id: string) {
    return this.entries.get(id)?.data;
  }

  parent(id: string) {
    return this.entries.get(id)?.parent ?? null;
  }

  children(parent: string | null) {
    let list = this.lists.get(parent);
    if (!list) {
      list = [];
      this.lists.set(parent, list);
    }
    return list;
  }

  /** Whether `id` is `ancestor` or nested in it. */
  isWithin(id: string | null, ancestor: string) {
    for (let at = id; at !== null; at = this.parent(at))
      if (at === ancestor) return true;
    return false;
  }

  /** Add a block, or move an existing one together with its children. */
  place(entry: Entry, index: number) {
    this.entries.set(entry.id, entry);
    this.children(entry.parent).splice(index, 0, entry.id);
  }

  detach(id: string) {
    const siblings = this.children(this.parent(id));
    siblings.splice(siblings.indexOf(id), 1);
  }

  /** Remove a block. Nested blocks that should survive take its place. */
  remove(id: string, survives: (id: string) => boolean) {
    // Removing a child lifts its survivors into this block, which goes too, so
    // go on until nothing is left inside.
    for (
      let [child] = this.children(id);
      child !== undefined;
      [child] = this.children(id)
    ) {
      const entry = this.entries.get(child);
      if (!entry || !survives(child)) {
        this.remove(child, survives);
        continue;
      }
      const parent = this.parent(id);
      this.detach(child);
      this.place({ ...entry, parent }, this.children(parent).indexOf(id));
    }
    this.detach(id);
    this.entries.delete(id);
  }

  /** @throws If a merged block is not valid. */
  blocks(parent: string | null = null): DocumentBlock[] {
    return this.children(parent).map((id) => {
      const block = { ...this.data(id), children: this.blocks(id), id };
      return readBlock(this.definition, block);
    });
  }
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Blocks whose place changed. Blocks that only shifted because a neighbor was
 * added or removed do not count.
 */
function movedBlocks(from: Tree, to: Tree) {
  const moved = new Set<string>();
  const parents = new Set<string | null>([null, ...to.entries.keys()]);
  for (const parent of parents) {
    const before = new Map(from.children(parent).map((id, i) => [id, i]));
    const stayed: { id: string; at: number }[] = [];
    for (const id of to.children(parent)) {
      const at = before.get(id);
      if (at !== undefined) stayed.push({ at, id });
      else if (from.has(id)) moved.add(id);
    }
    const inOrder = longestIncreasing(stayed.map(({ at }) => at));
    stayed.forEach(({ id }, index) => {
      if (!inOrder.has(index)) moved.add(id);
    });
  }
  return moved;
}

/** Indexes of one longest increasing subsequence. */
function longestIncreasing(values: readonly number[]) {
  const tails: { index: number; value: number }[] = [];
  const previous: number[] = [];
  values.forEach((value, index) => {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      const tail = tails[middle];
      if (tail && tail.value < value) low = middle + 1;
      else high = middle;
    }
    previous[index] = tails[low - 1]?.index ?? -1;
    tails[low] = { index, value };
  });
  const result = new Set<number>();
  for (let at = tails.at(-1)?.index ?? -1; at >= 0; at = previous[at] ?? -1)
    result.add(at);
  return result;
}

const UNSAFE = "Merging would drop writing.";

/** @throws For a table, so that its merge is rejected instead of losing cells. */
function textOf(data: Draft | undefined): InlineContent | undefined {
  const content = data?.content;
  if (
    content === undefined ||
    typeof content === "string" ||
    Array.isArray(content)
  )
    return content;
  throw new Error("Expected text, but the block holds a table.");
}

export function contentKind(data: BlockData, definition: DocumentDefinition) {
  return nodeDefinition(definition, data.type, "block").content;
}
function textPredicate(definition: DocumentDefinition) {
  return (data: Draft | undefined) =>
    !!data && ["inline", "text"].includes(contentKind(data, definition));
}
function fields(props: unknown): Record<string, unknown> {
  return typeof props === "object" && props !== null
    ? Object.fromEntries(Object.entries(props))
    : {};
}

/** The saved value, unless the incoming side changed it from the base. */
const pick = <T>(base: T, saved: T, incoming: T) =>
  same(incoming, base) ? saved : incoming;

/**
 * Everything about a block except its text. Each side's change to a field
 * applies; when both changed the same field, the newer change wins.
 */
function mergeShape(base: Draft, saved: Draft, incoming: Draft): Draft {
  const shape = ({ content: _, ...rest }: Draft): Draft => rest;
  const [from, ours, theirs] = [shape(base), shape(saved), shape(incoming)];
  // Props only fit their own block type.
  if (ours.type !== theirs.type) return pick(from, ours, theirs);
  if (!ours.props && !theirs.props) return theirs;
  const a = fields(from.props);
  const b = fields(ours.props);
  const c = fields(theirs.props);
  const props: Record<string, unknown> = {};
  for (const name of new Set([...Object.keys(b), ...Object.keys(c)])) {
    const value = pick(a[name], b[name], c[name]);
    if (value !== undefined) props[name] = value;
  }
  return { ...theirs, props };
}

/**
 * Combine two changed versions of a block. Text is merged letter by letter,
 * and everything else field by field, so both people's changes apply.
 *
 * @throws If that would drop something that one of them wrote.
 */
function mergeData(
  base: Draft,
  saved: Draft,
  incoming: Draft,
  definition: DocumentDefinition,
): Draft {
  // Equal insertions from independent writers are distinct occurrences.
  // Replayed edits have already been included in the base by reconciliation.
  if (same(saved, base)) return incoming;
  if (same(incoming, base)) return saved;
  const shape = mergeShape(base, saved, incoming);
  const versions = [base, saved, incoming];
  let content: Content;
  if (same(saved.content, base.content)) content = incoming.content;
  else if (same(incoming.content, base.content)) content = saved.content;
  else if (versions.every(textPredicate(definition)))
    content = mergeInline(textOf(base), textOf(saved), textOf(incoming));
  // Only Yjs can merge a table, see `typedContent`.
  else throw new Error(UNSAFE);
  return {
    ...shape,
    ...(content !== undefined && { content }),
  };
}

/**
 * Paragraphs that one side joined onto the end of the block before them, as
 * Backspace at the start of a paragraph does. Maps each joined block to the
 * block it went into.
 */
function joinedBlocks(base: Tree, side: Tree) {
  const isText = textPredicate(base.definition);
  const joined = new Map<string, string>();
  for (const [id, { data }] of base.entries) {
    if (side.has(id) || !isText(data)) continue;
    const siblings = base.children(base.parent(id));
    const before = siblings[siblings.indexOf(id) - 1];
    const target = before === undefined ? undefined : side.data(before);
    const text = textOf(data);
    if (
      before !== undefined &&
      isText(target) &&
      isText(base.data(before)) &&
      hasText(text) &&
      !same(textOf(base.data(before)), textOf(target)) &&
      endsWithInline(textOf(target), text)
    )
      joined.set(id, before);
  }
  return joined;
}

const hasText = (content: InlineContent | undefined) =>
  content !== undefined && joinInline(content, undefined).length > 0;

/**
 * Merge two versions of a document that changed the same blocks, the way
 * Google Docs does. Nothing is reported to anyone:
 *
 * - Text that both sides changed is merged letter by letter. Both people's new
 *   letters stay and every deletion applies.
 * - A block that one side removed while the other typed in it is removed, but
 *   the letters typed into it stay, where it was.
 * - Typing in a paragraph that the other side joined onto the one before it
 *   ends up in the joined paragraph.
 * - If both sides moved a block, the saved place wins.
 *
 * A table has no letters to keep once its rows, or the whole table, are gone.
 * The merge fails then, and so does one that leaves no place for the writing.
 *
 * @param versions.base - What the incoming writer started from.
 * @param versions.saved - The document as it is saved now.
 * @param versions.incoming - The writer's version.
 * @param options.mergedText - Result of merging text inside a block that both
 *   sides typed in, if Yjs could do it.
 * @param options.typedContent - Text of a block that one side typed in while the
 *   other replaced or removed it, merged with exactly the typed letters. For a
 *   removed block it holds only those letters.
 * @throws If the result would miss something that one side wrote.
 */
export function mergeBlocks(
  versions: Record<"base" | "saved" | "incoming", readonly DocumentBlock[]>,
  options: {
    definition: DocumentDefinition;
    mergedText(id: string): BlockData | undefined;
    typedContent?(id: string): Content;
  },
): { blocks: DocumentBlock[] } {
  const base = new Tree(versions.base, options.definition);
  const saved = new Tree(versions.saved, options.definition);
  const incoming = new Tree(versions.incoming, options.definition);
  const result = new Tree(versions.saved, options.definition);
  const isText = textPredicate(options.definition);
  const isAtom = (data: Draft) =>
    contentKind(data, options.definition) === "none";
  const movedHere = movedBlocks(base, incoming);
  const movedThere = movedBlocks(base, saved);

  // Joined paragraphs: the text goes into the block before, from both sides.
  const joins = new Map([
    ...joinedBlocks(base, saved),
    ...joinedBlocks(base, incoming),
  ]);
  const joinedInto = new Map<string, string[]>();
  for (const [id, target] of joins)
    joinedInto.set(target, [...(joinedInto.get(target) ?? []), id]);

  /**
   * What is left of a block that `removedIn` deleted and `edited` typed in:
   * only the typed letters, or nothing.
   *
   * @throws If it was a table, or became one, and has new writing.
   */
  const remnant = (
    id: string,
    removedIn: Tree,
    edited: Tree,
  ): Draft | undefined => {
    const original = base.data(id);
    const data = edited.data(id);
    if (!original || !data || removedIn.has(id) || joins.has(id)) return;
    if (!isText(original) || !isText(data)) {
      if (isAtom(data) || same(data.content, original.content)) return;
      throw new Error(UNSAFE);
    }
    const typed = textOf({ ...data, content: options.typedContent?.(id) });
    const added =
      typed === undefined
        ? addedInline(textOf(original), textOf(data))
        : hasText(typed)
          ? typed
          : undefined;
    return added ? { ...data, content: added } : undefined;
  };
  const remnants = new Map<string, Draft>();
  for (const id of base.entries.keys()) {
    const left = remnant(id, incoming, saved) ?? remnant(id, saved, incoming);
    if (left) remnants.set(id, left);
  }
  /** Blocks this merge must not remove. */
  const survives = (id: string) =>
    incoming.has(id) || !base.has(id) || remnants.has(id);

  // Add and move what the incoming writer added and moved, in reading order, so
  // that parents and preceding neighbors are already in place.
  const place = (id: string) => {
    const entry = incoming.entries.get(id);
    if (!entry) return;
    const isNew = !base.has(id) && !saved.has(id);
    const moves = saved.has(id) && movedHere.has(id) && !movedThere.has(id);
    if (isNew || (remnants.has(id) && !result.has(id)) || moves) {
      // A parent that the saved side removed is replaced by its own place.
      let at = id;
      let parent = entry.parent;
      while (parent !== null && !result.has(parent)) {
        at = parent;
        parent = incoming.parent(parent);
      }
      // The other side may have moved the new parent into this very block.
      if (!moves || !result.isWithin(parent, id)) {
        if (moves) result.detach(id);
        const siblings = result.children(parent);
        const order = incoming.children(incoming.parent(at));
        const index = order.indexOf(at);
        const before = order
          .slice(0, at === id ? index : index + 1)
          .reverse()
          .find((sibling) => siblings.includes(sibling));
        const after = order
          .slice(index + 1)
          .find((sibling) => siblings.includes(sibling));
        result.place(
          { data: result.data(id) ?? entry.data, id, parent },
          before !== undefined
            ? siblings.indexOf(before) + 1
            : after !== undefined
              ? siblings.indexOf(after)
              : siblings.length,
        );
      }
    }
    for (const child of incoming.children(id)) place(child);
  };
  for (const id of incoming.children(null)) place(id);

  // Remove only after moves, which may have taken children out.
  for (const id of base.entries.keys()) {
    if (!incoming.has(id) && result.has(id) && !remnants.has(id))
      result.remove(id, survives);
  }
  for (const id of joins.keys())
    if (result.has(id)) result.remove(id, survives);

  for (const [id, data] of remnants) {
    const entry = result.entries.get(id);
    if (entry) entry.data = data;
  }

  const versionOf = (tree: Tree, id: string): Draft | undefined => {
    const data = tree.data(id);
    const joined = joinedInto.get(id);
    if (!data || !joined) return data;
    // Treat the joined paragraphs as already joined on both sides.
    let content = textOf(data);
    for (const other of joined) {
      if (!tree.has(other)) continue;
      content = joinInline(content, textOf(tree.data(other)));
    }
    return { ...data, content };
  };

  for (const [id, entry] of result.entries) {
    if (remnants.has(id)) continue;
    const original = versionOf(base, id);
    const current = versionOf(saved, id);
    const data = versionOf(incoming, id);
    if (!original || !current || !data) continue;
    if (isAtom(data)) {
      // Targets are indivisible, even when Yjs merged individual attributes.
      entry.data = pick(original, current, data);
      if (
        entry.data === data &&
        !isAtom(current) &&
        !same(current.content, original.content)
      )
        throw new Error(UNSAFE);
      continue;
    }
    const bothChanged = !same(current, original) && !same(data, original);
    const typed = joinedInto.has(id) ? undefined : options.typedContent?.(id);
    entry.data =
      (bothChanged && !joinedInto.has(id) && options.mergedText(id)) ||
      (bothChanged && typed !== undefined
        ? { ...mergeShape(original, current, data), content: typed }
        : mergeData(original, current, data, options.definition));
  }

  return { blocks: result.blocks() };
}
