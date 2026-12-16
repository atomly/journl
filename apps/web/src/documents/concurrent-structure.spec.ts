import { randomUUID } from "node:crypto";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import {
  type DocumentOperation,
  documentRows,
  parseBlock,
} from "@acme/document";
import { expect, test } from "vitest";
import { reconcileConcurrentStructure } from "./concurrent-structure";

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
  });
  const ancestor = original.snapshot();
  original.destroy();

  /** Make a few random edits. Returns the update and the text it added. */
  function write(name: string) {
    const replica = createCollaborativeDocument({ update: ancestor });
    const before = replica.stateVector();
    for (let step = random(4); step >= 0; step--) {
      const rows = documentRows(replica.blocks()).blocks;
      const { id } = rows[random(rows.length)] as (typeof rows)[number];
      const content = `${name}${step}`;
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
    const ids = documentRows(replica.blocks()).blocks.map((row) => row.id);
    replica.destroy();
    return {
      added: text.match(new RegExp(`${name}\\d`, "g")) ?? [],
      ids,
      update,
    };
  }

  for (let round = 0; round < 60; round++) {
    const first = write("saved");
    const second = write("incoming");
    const current = createCollaborativeDocument({ update: ancestor });
    current.applyUpdate(first.update);
    const candidate = createCollaborativeDocument({
      update: current.snapshot(),
    });
    candidate.applyUpdate(second.update);
    const outcome = reconcileConcurrentStructure({
      ancestor,
      candidate,
      current,
      update: second.update,
      writeId: randomUUID(),
    });
    expect(outcome, `round ${round}`).toBeDefined();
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
