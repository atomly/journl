import { createHash } from "node:crypto";
import {
  type BlockData,
  type DocumentBlock,
  documentRows,
  parseBlock,
} from "@acme/document";

/** What a merge did that its writer did not ask for. */
export type MergeOutcome = {
  /** Blocks the writer removed that stay, because someone else edited them. */
  kept: string[];
  /** New blocks holding the writer's version of a block that could not be combined. */
  copied: string[];
};

type Entry = { id: string; parent: string | null; data: BlockData };

/** A block tree that is easy to look up and rearrange. */
class Tree {
  readonly entries = new Map<string, Entry>();
  private readonly lists = new Map<string | null, string[]>();

  constructor(blocks: readonly DocumentBlock[]) {
    for (const { id, parent_id: parent, data } of documentRows(blocks).blocks) {
      this.entries.set(id, { data, id, parent });
      this.children(parent).push(id);
    }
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
    for (const child of [...this.children(id)]) {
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

  blocks(parent: string | null = null): DocumentBlock[] {
    return this.children(parent).map((id) =>
      parseBlock({ ...this.data(id), children: this.blocks(id), id }),
    );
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
  const tails: number[] = [];
  const previous: number[] = [];
  values.forEach((value, index) => {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((values[tails[middle] as number] as number) < value) low = middle + 1;
      else high = middle;
    }
    previous[index] = tails[low - 1] ?? -1;
    tails[low] = index;
  });
  const result = new Set<number>();
  for (let at = tails.at(-1) ?? -1; at >= 0; at = previous[at] as number)
    result.add(at);
  return result;
}

/**
 * Blocks that one side removed but that must stay, because the other side put
 * work into them or into something nested in them.
 *
 * Moving a block is not work on it: if it was removed, it stays removed.
 */
function neededBlocks(base: Tree, removedIn: Tree, other: Tree) {
  const needed = new Set<string>();
  for (const [id, { data }] of other.entries) {
    const original = base.data(id);
    // Blocks that the removing side still has do not hold their parent back.
    if (removedIn.has(id) || (original && same(original, data))) continue;
    for (
      let at: string | null = id;
      at !== null && !needed.has(at);
      at = other.parent(at)
    )
      if (base.has(at) && !removedIn.has(at)) needed.add(at);
  }
  return needed;
}

/**
 * Combine two versions of a block when each changed a different part of it, such
 * as one person typing while the other turns the paragraph into a heading.
 */
function combineData(
  base: BlockData,
  saved: BlockData,
  incoming: BlockData,
): BlockData | undefined {
  if (same(saved, base) || same(saved, incoming)) return incoming;
  if (same(incoming, base)) return saved;
  const isText = (data: BlockData) =>
    data.type !== "table" && "content" in data;
  if (![base, saved, incoming].every(isText)) return;
  const split = (data: BlockData) => {
    const { content, ...shape } = data as BlockData & { content?: unknown };
    return { content, shape };
  };
  const [from, ours, theirs] = [split(base), split(saved), split(incoming)];
  const pick = (a: unknown, b: unknown, c: unknown) =>
    same(b, a) || same(b, c) ? c : same(c, a) ? b : undefined;
  const content = pick(from.content, ours.content, theirs.content);
  const shape = pick(from.shape, ours.shape, theirs.shape);
  if (content === undefined || shape === undefined) return;
  return { ...(shape as object), content } as BlockData;
}

/** The same write always produces the same copy, so later typing updates it. */
function copyId(writeId: string, blockId: string) {
  const hash = createHash("sha256").update(`${writeId}:${blockId}`).digest();
  hash.writeUInt8((hash.readUInt8(6) & 0x0f) | 0x80, 6);
  hash.writeUInt8((hash.readUInt8(8) & 0x3f) | 0x80, 8);
  return hash
    .toString("hex", 0, 16)
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/**
 * Merge two versions of a document that changed the same blocks.
 *
 * Nobody's writing is lost:
 *
 * - A block that one side removed and the other edited stays, with the edit.
 * - A block that both sides changed keeps both changes if they can be combined.
 *   Otherwise the saved version stays, and the incoming one is added below it.
 * - If both sides moved a block, the saved place wins.
 *
 * @param versions.base - What the incoming writer started from.
 * @param versions.saved - The document as it is saved now.
 * @param versions.incoming - The writer's version.
 * @param options.writeId - Names the copies. Follow-up writes must repeat it.
 * @param options.mergedText - Result of merging text inside a block that both
 *   sides typed in, if that is possible.
 */
export function mergeBlocks(
  versions: Record<"base" | "saved" | "incoming", readonly DocumentBlock[]>,
  options: {
    writeId: string;
    mergedText(id: string): BlockData | undefined;
  },
): MergeOutcome & { blocks: DocumentBlock[] } {
  const base = new Tree(versions.base);
  const saved = new Tree(versions.saved);
  const incoming = new Tree(versions.incoming);
  const result = new Tree(versions.saved);
  const kept = neededBlocks(base, incoming, saved);
  const restored = neededBlocks(base, saved, incoming);
  const movedHere = movedBlocks(base, incoming);
  const movedThere = movedBlocks(base, saved);
  const copied: string[] = [];

  // Add and move what the incoming writer added and moved, in reading order, so
  // that parents and preceding neighbors are already in place.
  const place = (id: string) => {
    const entry = incoming.entries.get(id);
    if (!entry) return;
    const isNew = !base.has(id) && !saved.has(id);
    const moves = saved.has(id) && movedHere.has(id) && !movedThere.has(id);
    if (isNew || restored.has(id) || moves) {
      const parent =
        entry.parent !== null && result.has(entry.parent) ? entry.parent : null;
      // The other side may have moved the new parent into this very block.
      if (!moves || !result.isWithin(parent, id)) {
        if (moves) result.detach(id);
        const siblings = result.children(parent);
        const order = incoming.children(entry.parent);
        const at = order.indexOf(id);
        const before = order
          .slice(0, at)
          .reverse()
          .find((sibling) => siblings.includes(sibling));
        const after = order
          .slice(at + 1)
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
    if (!incoming.has(id) && result.has(id) && !kept.has(id))
      result.remove(id, (child) => incoming.has(child));
  }

  for (const [id, { data }] of incoming.entries) {
    const entry = result.entries.get(id);
    const original = base.data(id);
    const current = saved.data(id);
    if (!entry || !original || !current) continue;
    const combined =
      combineData(original, current, data) ?? options.mergedText(id);
    if (combined) {
      entry.data = combined;
      continue;
    }
    const copy = copyId(options.writeId, id);
    const existing = result.entries.get(copy);
    if (existing) existing.data = data;
    else {
      const { parent } = entry;
      const index = result.children(parent).indexOf(id) + 1;
      result.place({ data, id: copy, parent }, index);
      copied.push(copy);
    }
  }

  return {
    blocks: result.blocks(),
    copied,
    // Removing the outermost block also removes what is nested in it.
    kept: [...kept].filter((id) => {
      const parent = result.parent(id);
      return parent === null || !kept.has(parent);
    }),
  };
}
