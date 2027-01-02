import { expect, test } from "vitest";
import {
  mergeCollaborationUpdates,
  openReplica,
} from "../engine/collaboration";
import { required } from "../engine/required";
import type { BlockData } from "../spec/reader";
import {
  type DocumentOperation,
  parseBlock,
  testDocument,
} from "../testing/contract";
import { tableCells } from "../testing/table";
import { mergeWrite, WriteMergeError } from "./merge-write";
import { ordered } from "./reconcile";

type Block = ReturnType<typeof parseBlock>;

const block = (id: string, children: Block[] = []) =>
  parseBlock({ children, content: id, id, type: "paragraph" });

const insert = (
  id: string,
  parentId: string | null,
  afterId: string | null = null,
): DocumentOperation => ({
  afterId,
  block: block(id),
  parentId,
  type: "insert",
});

const move = (id: string, parentId: string | null): DocumentOperation => ({
  afterId: null,
  id,
  parentId,
  type: "move",
});

const write = (id: string, content: string): DocumentOperation => ({
  data: { content, type: "paragraph" },
  id,
  type: "update",
});

function createState(...blocks: Block[]) {
  const document = openReplica({
    blocks,
    definition: testDocument,
  });
  const state = document.snapshot();
  document.destroy();
  return state;
}

/** Edit a copy of `state`, as one writer who has not seen anyone else's edits. */
function edit(state: Uint8Array, ...operations: DocumentOperation[]) {
  const document = openReplica({
    definition: testDocument,
    update: state,
  });
  const update = document.edit(operations);
  const result = { blocks: document.blocks(), state: document.snapshot() };
  document.destroy();
  if (!update) throw new Error("The operations changed nothing.");
  return { ...result, update };
}

/** Save two edits made on the same copy, one after the other. */
async function saveBoth(
  base: Uint8Array,
  first: Uint8Array,
  second: Uint8Array,
) {
  const saved = mergeWrite({
    definition: testDocument,
    state: base,
    update: first,
  });
  const merged = mergeWrite({
    ancestor: base,
    definition: testDocument,
    state: saved.state,
    update: second,
  });
  return merged.after;
}

const plain = (content: BlockData["content"]) =>
  Array.isArray(content)
    ? content
        .map((part) =>
          typeof part === "object" && "text" in part ? part.text : "",
        )
        .join("")
    : typeof content === "string"
      ? content
      : "";

const idsOf = (blocks: Block[]) => ordered(blocks).map(({ id }) => id);

test("two people each nest a first block under the same block", async () => {
  const base = createState(block("parent"), block("last"));

  const merged = await saveBoth(
    base,
    edit(base, insert("theirs", "parent")).update,
    edit(base, insert("mine", "parent")).update,
  );

  expect(idsOf(merged).sort()).toEqual(["last", "mine", "parent", "theirs"]);
  const parents = new Map(ordered(merged).map((row) => [row.id, row.parent]));
  expect(parents.get("mine")).toBe("parent");
  expect(parents.get("theirs")).toBe("parent");
});

test.each(["the move is saved first", "the new block is saved first"])(
  "one person moves the only nested block out while another adds one: %s",
  async (order) => {
    const base = createState(block("parent", [block("child")]), block("last"));
    const moved = edit(base, move("child", null)).update;
    const added = edit(base, insert("new", "parent")).update;

    const merged = await (order === "the move is saved first"
      ? saveBoth(base, moved, added)
      : saveBoth(base, added, moved));

    expect(idsOf(merged).sort()).toEqual(["child", "last", "new", "parent"]);
    const parents = new Map(ordered(merged).map((row) => [row.id, row.parent]));
    expect(parents.get("child")).toBeNull();
    expect(parents.get("new")).toBe("parent");
  },
);

test.each(["the outer move is saved first", "the inner move is saved first"])(
  "a block moves under one that somebody else moves: %s",
  async (order) => {
    const base = createState(block("a"), block("b"), block("c"));
    const inner = edit(base, move("a", "b")).update;
    const outer = edit(base, move("b", "c")).update;

    const merged = await (order === "the inner move is saved first"
      ? saveBoth(base, inner, outer)
      : saveBoth(base, outer, inner));

    expect(merged).toMatchObject([
      { children: [{ children: [{ id: "a" }], id: "b" }], id: "c" },
    ]);
  },
);

test("a block is added deep inside one that somebody else removes", async () => {
  const base = createState(
    block("outer", [block("inner", [block("deep")])]),
    block("last"),
  );

  const merged = await saveBoth(
    base,
    edit(base, insert("new", "deep")).update,
    edit(base, { id: "outer", type: "remove" }).update,
  );

  // The removal applies, and the new block takes the place of the old one.
  expect(merged).toMatchObject([{ id: "new" }, { id: "last" }]);
});

test("a writer moves a block it saved earlier, before seeing the text typed in it", async () => {
  const base = createState(block("a"), block("b"));
  const added = edit(base, insert("new", null, "b"));
  const typed = edit(added.state, write("new", "new and typed"));
  const moved = edit(added.state, move("new", null));

  const { after } = mergeWrite({
    ancestor: base,
    definition: testDocument,
    resumes: added.update,
    state: typed.state,
    update: mergeCollaborationUpdates([added.update, moved.update]),
  });

  expect(after).toMatchObject([
    { content: [{ text: "new and typed" }], id: "new" },
    { id: "a" },
    { id: "b" },
  ]);
});

test.each([
  ["", "one", "two"],
  [", beside other changes", "one", "two"],
])(
  "two people who typed in a block that a third one removed both keep their text%s",
  async (beside, first, second) => {
    // Each of them brought it back, because text that somebody types stays.
    const base = createState(block("a"), block("b"));
    const back = (text: string) => [
      insert("gone", null, "a"),
      write("gone", text),
      ...(beside ? [move("b", null), write("b", `b ${text}`)] : []),
    ];

    const merged = await saveBoth(
      base,
      edit(base, ...back(first)).update,
      edit(base, ...back(second)).update,
    );

    const found = merged.filter(({ id }) => id === "gone");
    expect(found).toHaveLength(1);
    const text = plain(found[0]?.content);
    expect([text.length, text.includes(first), text.includes(second)]).toEqual([
      first.length + second.length,
      true,
      true,
    ]);
  },
);

test("two people each move a short block and add to it", async () => {
  const base = createState(block("a"), block("buy milk"), block("c"));
  const first = edit(
    base,
    move("buy milk", null),
    write("buy milk", "On Monday, buy milk and bread"),
  );
  const second = edit(
    base,
    { afterId: "c", id: "buy milk", parentId: null, type: "move" },
    write("buy milk", "Remember to buy milk for the cake"),
  );
  const blocks = await saveBoth(base, first.update, second.update);
  expect(blocks.map(({ content }) => plain(content))).toEqual([
    "On Monday, Remember to buy milk and bread for the cake",
    "a",
    "c",
  ]);
});

const citation = (label: string) => ({
  props: { label, source: "source" },
  type: "citation" as const,
});
const words = (text: string) => ({ styles: {}, text, type: "text" as const });
type Inline = ReturnType<typeof citation> | ReturnType<typeof words>;

const fill = (id: string, ...content: Inline[]): DocumentOperation => ({
  data: { content, type: "paragraph" },
  id,
  type: "update",
});
/** Backspace at the start of `id`, or Delete at the end of `target`. */
const join = (id: string, target: string, text: string) => [
  write(target, text),
  { id, type: "remove" } as const,
];
/** Enter in the middle of `id`. */
const split = (id: string, head: string, tail: string, newId: string) => [
  write(id, head),
  {
    afterId: id,
    block: parseBlock({ content: tail, id: newId, type: "paragraph" }),
    parentId: null,
    type: "insert",
  } as const,
];

/** Blocks as `id:text`, with `@` for a reference. */
const outline = (blocks: Block[]) =>
  ordered(blocks)
    .map(({ data, id }) => {
      const parts = Array.isArray(data.content) ? data.content : [];
      const text = parts.map((part) =>
        typeof part === "object" && "text" in part ? part.text : "@",
      );
      return `${id}:${text.join("")}`;
    })
    .join(" ");

test.each([
  {
    first: [
      ...split("list", "Buy oat milk, ", "dark bread and salted butter", "1"),
      ...split("1", "dark bread ", "and salted butter", "2"),
    ],
    name: "one splits a line twice, the other once",
    result:
      "day:On Monday list:Buy oat  3:milk,  1:dark bread  2:and salted butter",
    reversed:
      "day:On Monday list:Buy oat  1: 2: 3:milk, dark bread and salted butter",
    second: split(
      "list",
      "Buy oat ",
      "milk, dark bread and salted butter",
      "3",
    ),
  },
  {
    first: join(
      "list",
      "day",
      "On Monday: Buy oat milk, dark rye bread and salted butter. Thanks!",
    ),
    name: "one joins a line and types around it, the other splits it",
    result:
      "day:On Monday: Buy oat milk, dark rye bread and salted butter. Thanks! 3:",
    reversed:
      "day:On Monday: Buy oat milk,  3:dark rye bread and salted butter. Thanks!",
    second: split(
      "list",
      "Buy oat milk, ",
      "dark bread and salted butter",
      "3",
    ),
  },
  {
    first: join(
      "list",
      "day",
      "On Buy oat milk, dark bread and salted butterMonday",
    ),
    name: "two people join lines in opposite directions, one of them in the middle",
    result: "day:On Buy oat milk, dark bread and salted butterMonday",
    reversed: "list:Buy oat milk, dark bread and salted butterOn Monday",
    second: join(
      "day",
      "list",
      "Buy oat milk, dark bread and salted butterOn Monday",
    ),
  },
])("$name", async ({ first, result, reversed, second }) => {
  const base = createState(
    parseBlock({ content: "On Monday", id: "day", type: "paragraph" }),
    parseBlock({
      content: "Buy oat milk, dark bread and salted butter",
      id: "list",
      type: "paragraph",
    }),
  );
  const one = edit(base, ...first).update;
  const two = edit(base, ...second).update;

  expect(outline(await saveBoth(base, one, two))).toBe(result);
  expect(outline(await saveBoth(base, two, one))).toBe(reversed);
});

test("one moves the end of a line away and back, the other splits there", () => {
  const base = createState(block("milk"), block("last"));
  const away = edit(base, ...split("milk", "mi", "lk", "new"));
  // The line reads as before, but Yjs has new letters in it.
  const back = edit(away.state, ...join("new", "milk", "milk"));
  const cut = edit(base, ...split("milk", "m", "ilk", "one"));

  const { after } = mergeWrite({
    ancestor: base,
    definition: testDocument,
    state: back.state,
    update: cut.update,
  });

  expect(outline(after)).toBe("milk:m one:ilk last:last");
});

test("a writer moves a line and moves it back, while somebody types in it", () => {
  const base = createState(block("tea"), block("milk"));
  const moved = edit(base, {
    afterId: "milk",
    id: "tea",
    parentId: null,
    type: "move",
  });
  const typed = edit(moved.state, write("tea", "oat tea"));
  const back = edit(moved.state, move("tea", null), write("tea", "tea!"));

  const { after } = mergeWrite({
    ancestor: base,
    definition: testDocument,
    resumes: moved.update,
    state: typed.state,
    update: mergeCollaborationUpdates([moved.update, back.update]),
  });

  expect(outline(after)).toBe("tea:oat tea! milk:milk");
});

test.each([
  {
    // Nobody deleted "tea", they only put it in different places.
    first: [move("tea", null), ...join("tea", "milk", "milktea")],
    name: "two people join the same paragraphs in opposite directions",
    result: "milk:milktea last:last",
    reversed: "tea:teamilk last:last",
    second: join("milk", "tea", "teamilk"),
  },
  {
    first: join("last", "milk", "milklast"),
    name: "one joins a paragraph with another one that somebody else joins",
    result: "tea:teamilklast",
    reversed: "tea:teamilklast",
    second: join("milk", "tea", "teamilk"),
  },
  {
    first: [write("milk", "oat milk")],
    name: "one types in a paragraph that the other joins",
    result: "tea:teaoat milk last:last",
    reversed: "tea:teaoat milk last:last",
    second: join("milk", "tea", "teamilk"),
  },
  {
    first: [{ id: "tea", type: "remove" } as const, write("milk", "oat milk")],
    name: "one types in a paragraph, the other joins it with a removed one",
    result: "tea:oat milk last:last",
    reversed: "tea:oat milk last:last",
    second: join("milk", "tea", "teamilk"),
  },
  {
    first: split("milk", "mi", "lk", "one"),
    name: "two people split a line in the same place",
    result: "tea:tea milk:mi two: one:lk last:last",
    reversed: "tea:tea milk:mi one: two:lk last:last",
    second: split("milk", "mi", "lk", "two"),
  },
  {
    first: split("milk", "mi", "lk", "one"),
    name: "two people split a line in different places",
    result: "tea:tea milk:mi two: one:lk last:last",
    reversed: "tea:tea milk:mi one:l two:k last:last",
    second: split("milk", "mil", "k", "two"),
  },
  {
    first: split("milk", "mi", "lk", "one"),
    name: "one splits a line, the other types behind that place",
    result: "tea:tea milk:mi one:lk, warm last:last",
    reversed: "tea:tea milk:mi one:lk, warm last:last",
    second: [write("milk", "milk, warm")],
  },
  {
    first: split("milk", "mi", "lk", "one"),
    name: "one splits a line, the other puts a reference in front of it",
    result: "tea:tea milk:@mi one:lk last:last",
    reversed: "tea:tea milk:@mi one:lk last:last",
    second: [fill("milk", citation("dairy"), words("milk"))],
  },
  {
    first: [write("milk", "milk, warm")],
    name: "one types, the other puts a reference in front of it",
    result: "tea:tea milk:@milk, warm last:last",
    reversed: "tea:tea milk:@milk, warm last:last",
    second: [fill("milk", citation("dairy"), words("milk"))],
  },
  {
    first: [write("milk", "milk, warm")],
    name: "one types, the other puts a reference in the middle",
    result: "tea:tea milk:mi@lk, warm last:last",
    reversed: "tea:tea milk:mi@lk, warm last:last",
    second: [fill("milk", words("mi"), citation("dairy"), words("lk"))],
  },
])("$name", async ({ first, result, reversed, second }) => {
  const base = createState(block("tea"), block("milk"), block("last"));
  const [one, two] = [first, second].map(
    (edits) => edit(base, ...edits).update,
  );
  if (!one || !two) throw new Error("Missing edits");

  expect(outline(await saveBoth(base, one, two))).toBe(result);
  expect(outline(await saveBoth(base, two, one))).toBe(reversed);
});

test("one person replaces all of a long note while the other types", async () => {
  // Ordinary text, as different texts then share many letters and words.
  const common = "the of and to in is that for with on as are this by".split(
    " ",
  );
  let seed = 7;
  const text = () =>
    Array.from({ length: 25 }, () => {
      seed = (seed * 48271) % 2147483647;
      return common[seed % common.length];
    }).join(" ");
  const note = (name: string) =>
    Array.from({ length: 300 }, (_, i) =>
      parseBlock({ content: text(), id: `${name}${i}`, type: "paragraph" }),
    );
  const [old, pasted] = [note("old"), note("new")];
  const base = createState(...old);
  const replaced = edit(
    base,
    ...pasted.map((block, i): DocumentOperation => {
      const afterId = pasted[i - 1]?.id ?? null;
      return { afterId, block, parentId: null, type: "insert" };
    }),
    ...old.map(({ id }): DocumentOperation => ({ id, type: "remove" })),
  );
  const typed = edit(base, write("old0", `${plain(old[0]?.content)} tonight`));

  // Comparing every old text with every new one takes half a minute.
  const merged = await saveBoth(base, replaced.update, typed.update);

  expect(merged).toHaveLength(301);
  expect(outline(merged)).toContain("old0: tonight");
});

test("no pair of edits loses a letter that nobody deleted", async () => {
  let seed = 11;
  const random = (limit: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  // Every letter is used once, so one letter tells whether an edit survived.
  let letter = 0x4e00;
  const newText = (length: number) =>
    Array.from({ length }, () => String.fromCharCode(letter++)).join("");
  const typed = (id: string, children: Block[] = []) =>
    parseBlock({ children, content: newText(8), id, type: "paragraph" });
  const row = () => ({ cells: tableCells(newText(3), newText(3)) });
  const original = [
    typed("a", [typed("b", [typed("c")]), typed("d")]),
    typed("e", [typed("f")]),
    parseBlock({
      content: { rows: [row(), row()], type: "tableContent" },
      id: "table",
      type: "table",
    }),
    typed("g"),
  ];
  const base = createState(...original);
  const lettersOf = (blocks: Block[]) =>
    new Set(JSON.stringify(blocks).match(/[\u4e00-\u9fff]/g));
  let added = 0;

  /** What one person does next. */
  function nextEdit(blocks: Block[]): DocumentOperation[] {
    const rows = ordered(blocks);
    const { data, id, parent } = required(rows[random(rows.length)]);
    const other = required(rows[random(rows.length)]);
    const isLeaf = !rows.some((row) => row.parent === id);
    const kind = random(9);
    if (kind === 0) return rows.length > 4 ? [{ id, type: "remove" }] : [];
    if (kind === 1) {
      // A block can't move into itself, so it goes to the top level then.
      let at: string | null = other.data.type === "table" ? id : other.id;
      while (at !== null && at !== id)
        at = rows.find((row) => row.id === at)?.parent ?? null;
      return [move(id, at === id ? null : other.id)];
    }
    const { content } = data;
    if (typeof content === "object" && "rows" in content) {
      const at = [random(2), random(2)];
      const rows = content.rows.map(({ cells }, r) => ({
        cells: tableCells(
          ...cells.map((cell, c) => {
            const isHere = r === at[0] && c === at[1];
            return `${plain(cell.content)}${isHere ? newText(1) : ""}`;
          }),
        ),
      }));
      return [
        {
          data: {
            content: { rows, type: "tableContent" },
            type: "table",
          },
          id,
          type: "update",
        },
      ];
    }
    const letters = plain(content);
    const cut = random(letters.length + 1);
    const [head, tail] = [letters.slice(0, cut), letters.slice(cut)];
    const newId = `new${added++}`;
    if (kind === 2)
      return [
        { afterId: null, block: typed(newId), parentId: id, type: "insert" },
      ];
    if (kind === 3 && isLeaf && other.id !== id && other.data.type !== "table")
      return join(id, other.id, `${plain(other.data.content)}${letters}`);
    if (kind === 4 || kind === 5)
      return [
        write(id, head),
        {
          afterId: id,
          block: parseBlock({ content: tail, id: newId, type: "paragraph" }),
          parentId: parent,
          type: "insert",
        },
      ];
    if (kind === 6)
      return [fill(id, words(head), citation(newText(1)), words(tail))];
    return [write(id, `${head}${newText(1)}${tail}`)];
  }

  /** A few random edits on one copy. */
  function someone() {
    const document = openReplica({ definition: testDocument, update: base });
    const before = document.stateVector();
    for (let step = random(3); step >= 0; step--) {
      const operations = nextEdit(document.blocks());
      if (operations.length) document.edit(operations);
    }
    const blocks = document.blocks();
    const update = document.updateSince(before);
    document.destroy();
    return { ids: new Set(idsOf(blocks)), letters: lettersOf(blocks), update };
  }

  const known = { ids: new Set(idsOf(original)), letters: lettersOf(original) };
  let refused = 0;
  for (let round = 0; round < 120; round++) {
    const first = someone();
    const second = someone();
    /** Everything that somebody added, and what nobody removed. */
    const kept = (from: "ids" | "letters") =>
      [...new Set([...first[from], ...second[from]])].filter(
        (one) =>
          !known[from].has(one) ||
          (first[from].has(one) && second[from].has(one)),
      );
    let merged: Block[];
    try {
      merged = await saveBoth(base, first.update, second.update);
    } catch (error) {
      // Not every pair of edits of a table can be merged. Nothing is lost.
      expect(error).toBeInstanceOf(WriteMergeError);
      refused++;
      continue;
    }
    const ids = idsOf(merged);
    expect(new Set(ids).size, `round ${round}`).toBe(ids.length);
    expect(ids, `round ${round}`).toEqual(expect.arrayContaining(kept("ids")));
    expect([...lettersOf(merged)], `round ${round}`).toEqual(
      expect.arrayContaining(kept("letters")),
    );
  }
  expect(refused).toBeLessThan(12);
}, 20_000);
