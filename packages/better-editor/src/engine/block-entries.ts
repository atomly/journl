import type { BlockMenuEntry, DocumentDefinition } from "../spec/types";

/** A menu entry together with the type of the block that it makes. */
export type BlockEntry = Omit<BlockMenuEntry, "props"> & {
  props?: Record<string, unknown>;
  type: string;
};

const cache = new WeakMap<DocumentDefinition, readonly BlockEntry[]>();

/**
 * Everything that a definition offers to add, group by group.
 *
 * Groups and entries follow the order of the definition. In each group, the
 * blocks that start with it come first: the toggle list before the headings,
 * whose first entries are in another group.
 */
export function blockEntries(
  definition: DocumentDefinition,
): readonly BlockEntry[] {
  let entries = cache.get(definition);
  if (!entries) {
    entries = readEntries(definition);
    cache.set(definition, entries);
  }
  return entries;
}

function readEntries(definition: DocumentDefinition): BlockEntry[] {
  const blocks = definition.flatMap((node) =>
    node.kind === "block" && node.menu?.length
      ? [{ home: node.menu[0]?.group, menu: node.menu, type: node.name }]
      : [],
  );
  const groups = new Set([
    ...blocks.map(({ home }) => home),
    ...blocks.flatMap(({ menu }) => menu.map(({ group }) => group)),
  ]);
  return [...groups].flatMap((group) =>
    [
      ...blocks.filter(({ home }) => home === group),
      ...blocks.filter(({ home }) => home !== group),
    ].flatMap(({ menu, type }) =>
      menu
        .filter((entry) => entry.group === group)
        .map((entry) => ({ ...entry, props: record(entry.props), type })),
    ),
  );
}

function record(props: unknown): Record<string, unknown> | undefined {
  return props && typeof props === "object" ? { ...props } : undefined;
}

/**
 * The entry that describes a block as it is now, such as "Heading 2".
 *
 * A property that was never set counts as `false`. When no entry fits exactly,
 * it is the one that fits best.
 */
export function entryOf(
  definition: DocumentDefinition,
  type: string,
  props?: Record<string, unknown> | null,
): BlockEntry | undefined {
  const fit = (entry: BlockEntry) =>
    Object.entries(entry.props ?? {}).filter(
      ([name, value]) => (props?.[name] ?? false) === value,
    ).length;
  return blockEntries(definition)
    .filter((entry) => entry.type === type)
    .reduce<BlockEntry | undefined>(
      (best, entry) => (best && fit(best) >= fit(entry) ? best : entry),
      undefined,
    );
}
