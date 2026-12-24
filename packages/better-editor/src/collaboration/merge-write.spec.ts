import { expect, test } from "vitest";
import {
  createCollaborativeDocument,
  mergeCollaborationUpdates,
} from "../engine/collaboration";
import {
  type DocumentOperation,
  parseBlock,
  testDocument,
} from "../testing/contract";
import { mergeWrite } from "./merge-write";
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
  const document = createCollaborativeDocument({
    blocks,
    definition: testDocument,
  });
  const state = document.snapshot();
  document.destroy();
  return state;
}

/** Edit a copy of `state`, as one writer who has not seen anyone else's edits. */
function edit(state: Uint8Array, ...operations: DocumentOperation[]) {
  const document = createCollaborativeDocument({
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
    ancestor: base,
    definition: testDocument,
    stale: false,
    state: base,
    structureChanged: false,
    update: first,
  });
  const merged = mergeWrite({
    ancestor: base,
    definition: testDocument,
    stale: true,
    state: saved.state,
    structureChanged: saved.structural,
    update: second,
  });
  return merged.after;
}

const plain = (content: Block["content"]) =>
  Array.isArray(content)
    ? content
        .map((part) =>
          typeof part === "object" && "text" in part ? part.text : "",
        )
        .join("")
    : content;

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
    stale: true,
    state: typed.state,
    structureChanged: false,
    update: mergeCollaborationUpdates([added.update, moved.update]),
  });

  expect(after).toMatchObject([
    { content: [{ text: "new and typed" }], id: "new" },
    { id: "a" },
    { id: "b" },
  ]);
});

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

test("no pair of edits to nested blocks loses a block or typed text", async () => {
  let seed = 11;
  const random = (limit: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  const base = createState(
    block("a", [block("b", [block("c")]), block("d")]),
    block("e", [block("f")]),
    block("g"),
  );
  const original = idsOf(edit(base, write("a", "changed")).blocks);
  // Every letter is used once, so one letter tells whether an edit survived.
  let letter = 0x4e00;

  /** A few random edits on one copy, and the text that must survive. */
  function someone() {
    const document = createCollaborativeDocument({
      definition: testDocument,
      update: base,
    });
    const before = document.stateVector();
    const typed = new Map<string, string>();
    for (let step = 0; step < 4; step++) {
      const rows = ordered(document.blocks());
      const { id, parent, data } = rows[random(rows.length)] ?? {};
      if (id === undefined || parent === undefined || !data) break;
      const { id: other } = rows[random(rows.length)] ?? {};
      const added = String.fromCharCode(letter++);
      const text = Array.isArray(data.content)
        ? data.content
            .map((run) =>
              typeof run === "object" && "text" in run ? run.text : "",
            )
            .join("")
        : "";
      const kind = random(6);
      if (kind === 0) {
        const name = `${id}${added}`;
        document.edit([insert(name, id)]);
        typed.set(name, added);
      } else if (kind === 1) {
        document.edit([write(id, text + added)]);
        typed.set(id, (typed.get(id) ?? "") + added);
      } else if (kind === 2) {
        document.edit([
          {
            data: {
              content: text + added,
              props: { level: 2 },
              type: "heading",
            },
            id,
            type: "update",
          },
        ]);
        typed.set(id, (typed.get(id) ?? "") + added);
      } else if (kind === 3 && rows.length > 4) {
        document.edit([{ id, type: "remove" }]);
      } else if (other !== undefined) {
        // A block can't move into itself, so it goes to the top level then.
        let at: string | null = other;
        while (at !== null && at !== id)
          at = rows.find((row) => row.id === at)?.parent ?? null;
        document.edit([move(id, at === id ? null : other)]);
      }
    }
    const ids = new Set(idsOf(document.blocks()));
    // Text that its own writer removed again does not have to survive.
    const letters = [...typed].flatMap(([id, text]) =>
      ids.has(id) ? [...text] : [],
    );
    const update = document.updateSince(before);
    document.destroy();
    return { ids, letters, update };
  }

  for (let round = 0; round < 150; round++) {
    const first = someone();
    const second = someone();
    const merged = await saveBoth(base, first.update, second.update);
    const ids = idsOf(merged);
    const text = JSON.stringify(merged);

    expect(new Set(ids).size, `round ${round}`).toBe(ids.length);
    for (const id of new Set([...first.ids, ...second.ids]))
      if (!original.includes(id) || (first.ids.has(id) && second.ids.has(id)))
        expect(ids, `round ${round}`).toContain(id);
    for (const added of [...first.letters, ...second.letters])
      expect(text, `round ${round}`).toContain(added);
  }
}, 20_000);
