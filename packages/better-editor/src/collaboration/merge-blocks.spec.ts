import { expect, test } from "vitest";
import type { DocumentBlock } from "../spec/reader";
import { parseBlock, testDocument } from "../testing/contract";
import { mergeBlocks } from "./merge-blocks";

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
      const nested = block.children?.length
        ? `[${outline(block.children)}]`
        : "";
      return `${block.id}:${text}${nested}`;
    })
    .join(" ");

function merge(
  base: DocumentBlock[],
  saved: DocumentBlock[],
  incoming: DocumentBlock[],
) {
  const result = mergeBlocks(
    { base, incoming, saved },
    { definition: testDocument, mergedText: () => undefined },
  );
  return { ...result, outline: outline(result.blocks) };
}

test("a block removed while someone typed in it leaves only the typing, in either order", () => {
  const base = [p("a"), p("b", "old text"), p("c")];
  const typed = [p("a"), p("b", "old new text"), p("c")];
  const removed = [p("a"), p("c", "also")];
  expect(merge(base, typed, removed).outline).toBe("a:a b:new  c:also");
  expect(merge(base, removed, typed).outline).toBe("a:a b:new  c:also");
});

test("removing a block that the other side only reformatted or moved removes it", () => {
  const base = [p("a"), p("b"), p("c")];
  const removed = [p("a"), p("c")];
  for (const other of [
    [p("a"), heading("b"), p("c")],
    [p("b"), p("a"), p("c")],
  ]) {
    expect(merge(base, other, removed).outline).toBe("a:a c:c");
    expect(merge(base, removed, other).outline).toBe("a:a c:c");
  }
});

test("typing in a nested block whose parent was removed stays where the parent was", () => {
  const base = [p("a", "a", [p("b"), p("c")]), p("d")];
  const edited = [p("a", "a", [p("b"), p("c", "c!")]), p("d")];
  expect(merge(base, edited, [p("d")]).outline).toBe("c:! d:d");
  expect(merge(base, [p("d")], edited).outline).toBe("c:! d:d");
});

test("a new block inside a removed one stays where it was", () => {
  const base = [p("a"), p("b")];
  const nested = [p("a", "a", [p("c")]), p("b")];
  expect(merge(base, nested, [p("b")]).outline).toBe("c:c b:b");
  expect(merge(base, [p("b")], nested).outline).toBe("c:c b:b");
});

test("a removed parent whose child was moved out is really removed", () => {
  const base = [p("a", "a", [p("b")]), p("c")];
  const unwrapped = [p("b"), p("c")];
  const typed = [p("a", "a", [p("b", "new")]), p("c")];
  expect(merge(base, typed, unwrapped).outline).toBe("b:new c:c");
  expect(merge(base, unwrapped, typed).outline).toBe("b:new c:c");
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
      outline: "a:new",
    });
});

test("text that both sides changed is merged letter by letter", () => {
  const base = [p("a", "The cat sat."), p("b")];
  const saved = [heading("a", "The black cat sat."), p("b")];
  const incoming = [p("a", "The cat sat down."), p("b")];
  expect(merge(base, saved, incoming)).toMatchObject({
    blocks: [{ type: "heading" }, { type: "paragraph" }],
    outline: "a:The black cat sat down. b:b",
  });
  // Words added in the same place both stay, the saved one first.
  expect(
    merge([p("a", "A cat")], [p("a", "A big cat")], [p("a", "A fat cat")])
      .outline,
  ).toBe("a:A big fat cat");
  // A replaced word replaces the other side's smaller edit inside it.
  expect(
    merge([p("a", "colour")], [p("a", "color")], [p("a", "hue")]).outline,
  ).toBe("a:hue");
});

test("typing in a paragraph that the other side joined onto the one before it is kept", () => {
  const base = [p("a", "first"), p("b", "second"), p("c")];
  const joined = [p("a", "firstsecond"), p("c")];
  const typed = [p("a", "first"), p("b", "second line"), p("c")];
  expect(merge(base, joined, typed).outline).toBe("a:firstsecond line c:c");
  expect(merge(base, typed, joined).outline).toBe("a:firstsecond line c:c");
  // Both joined: the text is not repeated.
  expect(merge(base, joined, joined).outline).toBe("a:firstsecond c:c");
});

test("additions on both sides keep their neighbors", () => {
  const base = [p("a"), p("b")];
  expect(
    merge(base, [p("a"), p("x"), p("b", "b2")], [p("a"), p("y")]).outline,
  ).toBe("a:a y:y x:x b:2");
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

test("random concurrent edits never lose new letters", () => {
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
  /** A word that only uses this side's letters, so it cannot come from another side. */
  const word = (side: string) => {
    const letters = {
      base: "0123456789",
      incoming: "klmnopqrst",
      saved: "ABCDEFGHIJ",
    }[side] as string;
    return [...String(next++)].map((digit) => letters[Number(digit)]).join("");
  };
  /** Apply random edits. */
  const edit = (nodes: Node[], side: string) => {
    for (let step = random(5); step >= 0; step--) {
      const action = random(4);
      if (!nodes.length || action === 0) {
        const targets = lists(nodes);
        const target = targets[random(targets.length)] as Node[];
        const id = `${side}${next}`;
        target.splice(random(target.length + 1), 0, {
          children: [],
          id,
          text: `${side} wrote ${word(side)}`,
        });
        continue;
      }
      const { index, list } = pick(nodes);
      if (action === 1)
        (list[index] as Node).text = `${side} wrote ${word(side)}`;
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
    const texts = outline(blocks);
    // Each side's new words stay in order, even when merged with the other's.
    const written = [...flatten(saved), ...flatten(incoming)]
      .filter(({ text }) => !text.startsWith("base"))
      .map(({ text }) => text.match(/^\w+ wrote (\w+)$/)?.[1]);
    for (const word of written)
      expect(inOrder(texts, word as string), `round ${round}: ${word}`).toBe(
        true,
      );
    const inBoth = new Set(flatten(saved).map(({ id }) => id));
    for (const { id } of flatten(incoming))
      if (inBoth.has(id))
        expect(result, `round ${round}`).toContain(`"id":"${id}"`);
  }
});

/** Whether the letters of `word` appear in `text` in order. */
function inOrder(text: string, word: string) {
  let at = 0;
  for (const letter of text) if (letter === word[at]) at++;
  return at === word.length;
}

test("two replacements never assemble a card target from different edits", () => {
  const card = (documentId: string, blockId: string) =>
    parseBlock({
      id: "card",
      props: {
        blockId,
        documentId,
        label: "Target",
        targetKind: "document",
        url: `/pages/${documentId}`,
        version: 1,
      },
      type: "bookmark",
    });
  const incoming = card("third", "");
  const result = merge(
    [card("first", "")],
    [card("second", "old-block")],
    [incoming],
  );
  expect(result.blocks[0]?.props).toEqual(incoming.props);
});
