import { type DocumentBlock, parseBlock } from "@acme/document";
import { expect, test } from "vitest";
import { mergeBlocks } from "./merge-blocks";

const writeId = "write";
const p = (id: string, content = id, children: DocumentBlock[] = []) =>
  parseBlock({ children, content, id, type: "paragraph" });
const heading = (id: string, content = id) =>
  parseBlock({ content, id, props: { level: 2 }, type: "heading" });

/** Blocks as `id:text`, with nested blocks in brackets. */
const outline = (blocks: readonly DocumentBlock[]): string =>
  blocks
    .map((block) => {
      const content = "content" in block ? block.content : undefined;
      const text = Array.isArray(content)
        ? content
            .map((part) =>
              typeof part === "object" && "text" in part ? part.text : "",
            )
            .join("")
        : content;
      const name = /^[a-z]$/.test(block.id) ? block.id : "copy";
      const nested = block.children?.length
        ? `[${outline(block.children)}]`
        : "";
      return `${name}:${text}${nested}`;
    })
    .join(" ");

function merge(
  base: DocumentBlock[],
  saved: DocumentBlock[],
  incoming: DocumentBlock[],
) {
  const result = mergeBlocks(
    { base, incoming, saved },
    { mergedText: () => undefined, writeId },
  );
  return { ...result, outline: outline(result.blocks) };
}

test("an edited block stays when the other side removed it, in either order", () => {
  const base = [p("a"), p("b"), p("c")];
  const edited = [p("a"), p("b", "new"), p("c")];
  const removed = [p("a"), p("c", "also")];
  expect(merge(base, edited, removed)).toMatchObject({
    copied: [],
    kept: ["b"],
    outline: "a:a b:new c:also",
  });
  expect(merge(base, removed, edited)).toMatchObject({
    copied: [],
    kept: [],
    outline: "a:a b:new c:also",
  });
});

test("an edited nested block keeps its parent, but not its untouched sibling", () => {
  const base = [p("a", "a", [p("b"), p("c")]), p("d")];
  const edited = [p("a", "a", [p("b"), p("c", "new")]), p("d")];
  expect(merge(base, edited, [p("d")])).toMatchObject({
    kept: ["a"],
    outline: "a:a[c:new] d:d",
  });
  expect(merge(base, [p("d")], edited)).toMatchObject({
    kept: [],
    outline: "a:a[c:new] d:d",
  });
});

test("writing added inside a removed block keeps that block", () => {
  const base = [p("a"), p("b")];
  const nested = [p("a", "a", [p("c")]), p("b")];
  expect(merge(base, nested, [p("b")]).outline).toBe("a:a[c:c] b:b");
  expect(merge(base, [p("b")], nested).outline).toBe("a:a[c:c] b:b");
});

test("a removed parent whose child was moved out is really removed", () => {
  const base = [p("a", "a", [p("b")]), p("c")];
  const unwrapped = [p("b"), p("c")];
  const typed = [p("a", "a", [p("b", "new")]), p("c")];
  expect(merge(base, typed, unwrapped)).toMatchObject({
    kept: [],
    outline: "b:new c:c",
  });
  expect(merge(base, unwrapped, typed).outline).toBe("b:new c:c");
});

test("only moving a removed block does not bring it back", () => {
  const base = [p("a"), p("b"), p("c")];
  expect(merge(base, [p("a"), p("c")], [p("b"), p("a"), p("c")]).outline).toBe(
    "a:a c:c",
  );
  expect(merge(base, [p("b"), p("a"), p("c")], [p("a"), p("c")]).outline).toBe(
    "a:a c:c",
  );
});

test("a move and typing, or a heading and typing, are combined", () => {
  const base = [p("a"), p("b"), p("c")];
  const moved = [p("b"), p("a"), p("c")];
  const typed = [p("a", "new"), p("b"), p("c")];
  expect(merge(base, moved, typed).outline).toBe("b:b a:new c:c");
  expect(merge(base, typed, moved).outline).toBe("b:b a:new c:c");
  for (const [saved, incoming] of [
    [heading("a"), p("a", "new")],
    [p("a", "new"), heading("a")],
  ] as const)
    expect(merge([p("a")], [saved], [incoming])).toMatchObject({
      blocks: [{ type: "heading" }],
      copied: [],
      outline: "a:new",
    });
});

test("versions that cannot be combined are both kept, without repeating the copy", () => {
  const base = [p("a"), p("b")];
  const saved = [p("a", "theirs"), p("b")];
  const first = [p("a", "mine"), p("b")];
  const merged = merge(base, saved, first);
  expect(merged.outline).toBe("a:theirs copy:mine b:b");
  expect(merged.copied).toEqual([merged.blocks[1]?.id]);

  // The writer typed on before seeing that result.
  const next = merge(first, merged.blocks, [p("a", "mine too"), p("b")]);
  expect(next.outline).toBe("a:theirs copy:mine too b:b");
  expect(next.copied).toEqual([]);
  // Typing elsewhere does not touch the copy.
  expect(
    merge(first, merged.blocks, [p("a", "mine"), p("b", "x")]).outline,
  ).toBe("a:theirs copy:mine b:x");
});

test("additions on both sides keep their neighbors", () => {
  const base = [p("a"), p("b")];
  expect(
    merge(base, [p("a"), p("x"), p("b", "new")], [p("a"), p("y")]),
  ).toMatchObject({ kept: ["b"], outline: "a:a y:y x:x b:new" });
});

test("moves that would nest two blocks in each other leave the saved place", () => {
  const base = [p("a"), p("b")];
  const aInB = [p("b", "b", [p("a")])];
  const bInA = [p("a", "a", [p("b")])];
  expect(merge(base, aInB, bInA).outline).toBe("b:b[a:a]");
});

test("a block moved into a removed parent survives", () => {
  const base = [p("a"), p("b"), p("c")];
  const nested = [p("a", "a", [p("b")]), p("c")];
  expect(merge(base, nested, [p("b"), p("c")]).outline).toBe("b:b c:c");
  expect(merge(base, [p("b"), p("c")], nested).outline).toContain("b:b");
});

test("random concurrent edits never lose writing", () => {
  let seed = 1;
  const random = (limit: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  type Node = { id: string; text: string; children: Node[] };
  const build = (nodes: Node[]): DocumentBlock[] =>
    nodes.map((node) => p(node.id, node.text, build(node.children)));
  const lists = (nodes: Node[]): Node[][] => [
    nodes,
    ...nodes.flatMap((node) => lists(node.children)),
  ];
  const pick = (nodes: Node[]) => {
    const filled = lists(nodes).filter((list) => list.length);
    const list = filled[random(filled.length)] as Node[];
    return { index: random(list.length), list };
  };
  let next = 0;
  /** Apply random edits. Returns the texts this side wrote and still has. */
  const edit = (nodes: Node[], side: string) => {
    for (let step = random(5); step >= 0; step--) {
      const action = random(4);
      if (!nodes.length || action === 0) {
        const targets = lists(nodes);
        const target = targets[random(targets.length)] as Node[];
        const id = `${side}${next++}`;
        target.splice(random(target.length + 1), 0, {
          children: [],
          id,
          text: `${side} wrote ${id}`,
        });
        continue;
      }
      const { index, list } = pick(nodes);
      if (action === 1) (list[index] as Node).text = `${side} wrote ${next++}`;
      else {
        const [taken] = list.splice(index, 1) as [Node];
        if (action === 2) continue;
        const targets = lists(nodes);
        const target = targets[random(targets.length)] as Node[];
        target.splice(random(target.length + 1), 0, taken);
      }
    }
  };
  const flatten = (nodes: Node[]): Node[] =>
    nodes.flatMap((node) => [node, ...flatten(node.children)]);

  for (let round = 0; round < 500; round++) {
    const original: Node[] = [];
    edit(original, "base");
    edit(original, "base");
    const saved = structuredClone(original);
    const incoming = structuredClone(original);
    edit(saved, "saved");
    edit(incoming, "incoming");
    const { blocks } = merge(build(original), build(saved), build(incoming));
    const result = JSON.stringify(blocks);
    const written = [...flatten(saved), ...flatten(incoming)]
      .map(({ text }) => text)
      .filter((text) => !text.startsWith("base"));
    for (const text of written)
      expect(result, `round ${round}`).toContain(`"${text}"`);
    const inBoth = new Set(flatten(saved).map(({ id }) => id));
    for (const { id } of flatten(incoming))
      if (inBoth.has(id))
        expect(result, `round ${round}`).toContain(`"id":"${id}"`);
  }
});
