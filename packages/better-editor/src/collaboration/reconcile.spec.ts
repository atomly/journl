import { expect, test } from "vitest";
import {
  createCollaborativeDocument,
  createReplica,
} from "../engine/collaboration";
import {
  type DocumentOperation,
  parseBlock,
  testDocument,
} from "../testing/contract";
import { ordered, reconcileConcurrentStructure } from "./reconcile";

test("any two overlapping edits merge into a valid document with both writers' text", () => {
  let seed = 7;
  const random = (limit: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  const original = createCollaborativeDocument({
    blocks: ["a", "b", "c", "d"].map((id) =>
      parseBlock({
        children:
          id === "b"
            ? [parseBlock({ content: "nested", id: "n", type: "paragraph" })]
            : [],
        content: id,
        id,
        type: "paragraph",
      }),
    ),
    definition: testDocument,
  });
  const ancestor = original.snapshot();
  original.destroy();

  /** Make a few random edits. Returns the update and the text it added. */
  function write(name: string) {
    const replica = createCollaborativeDocument({
      definition: testDocument,
      update: ancestor,
    });
    const before = replica.stateVector();
    for (let step = random(4); step >= 0; step--) {
      const rows = ordered(replica.blocks());
      const { id } = rows[random(rows.length)] as (typeof rows)[number];
      // Upper case never shares letters with the lower-case original text.
      // See `mergeInline` for what happens when a rewrite does.
      const content = `${name.toUpperCase()}${step}`;
      const operation: DocumentOperation = [
        {
          data: { content, type: "paragraph" as const },
          id,
          type: "update" as const,
        },
        {
          data: {
            content,
            props: { level: 2 as const },
            type: "heading" as const,
          },
          id,
          type: "update" as const,
        },
        { id, type: "remove" as const },
        { afterId: null, id, parentId: null, type: "move" as const },
      ][random(rows.length > 1 ? 4 : 2)] as DocumentOperation;
      replica.edit([operation]);
    }
    const text = JSON.stringify(replica.blocks());
    const update = replica.updateSince(before);
    const ids = ordered(replica.blocks()).map((row) => row.id);
    replica.destroy();
    return {
      added: text.match(new RegExp(`${name.toUpperCase()}\\d`, "g")) ?? [],
      ids,
      update,
    };
  }

  for (let round = 0; round < 60; round++) {
    const first = write("saved");
    const second = write("incoming");
    const current = createReplica({
      definition: testDocument,
      update: ancestor,
    });
    current.applyUpdate(first.update);
    const candidate = createReplica({
      definition: testDocument,
      update: current.snapshot(),
    });
    candidate.applyUpdate(second.update);
    const outcome = reconcileConcurrentStructure({
      ancestor,
      candidate,
      current,
      update: second.update,
    });
    expect(outcome, `round ${round}`).toBe(true);
    const result = JSON.stringify(candidate.blocks());
    for (const id of first.ids)
      if (second.ids.includes(id))
        expect(result, `round ${round}`).toContain(`"id":"${id}"`);
    // Plain typing in one block is merged by Yjs, letter by letter.
    for (const text of [...first.added, ...second.added])
      if (!result.includes(text))
        expect(mergedLetters(result, text), `round ${round}: ${text}`).toBe(
          true,
        );
    current.destroy();
    candidate.destroy();
  }
}, 20_000);

function mergedLetters(result: string, text: string) {
  const texts = [...result.matchAll(/"text":"([^"]*)"/g)].map(
    (m) => m[1] ?? "",
  );
  return texts.some((candidate) => {
    let at = 0;
    for (const letter of candidate) if (letter === text[at]) at++;
    return at === text.length;
  });
}

test("typing in a block that the other side removed keeps exactly the typed letters", () => {
  const original = createCollaborativeDocument({
    blocks: [
      parseBlock({ content: "nested", id: "n", type: "paragraph" }),
      parseBlock({ content: "other", id: "o", type: "paragraph" }),
    ],
    definition: testDocument,
  });
  const ancestor = original.snapshot();
  original.destroy();
  const edit = (operations: DocumentOperation[]) => {
    const replica = createCollaborativeDocument({
      definition: testDocument,
      update: ancestor,
    });
    const update = replica.edit(operations) as Uint8Array;
    replica.destroy();
    return update;
  };
  // Shares "s", "e" and "d" with the old text, which a comparison of the two
  // versions alone would count as old letters.
  const typed = edit([
    {
      data: { content: "saved1", type: "paragraph" },
      id: "n",
      type: "update",
    },
  ]);
  const removed = edit([{ id: "n", type: "remove" }]);
  for (const [first, second] of [
    [typed, removed],
    [removed, typed],
  ] as const) {
    const current = createReplica({
      definition: testDocument,
      update: ancestor,
    });
    current.applyUpdate(first);
    const candidate = createReplica({
      definition: testDocument,
      update: current.snapshot(),
    });
    candidate.applyUpdate(second);
    expect(
      reconcileConcurrentStructure({
        ancestor,
        candidate,
        current,
        update: second,
      }),
    ).toBe(true);
    expect(candidate.blocks()).toMatchObject([
      { content: [{ text: "saved1" }], id: "n" },
      { id: "o" },
    ]);
    current.destroy();
    candidate.destroy();
  }
});
