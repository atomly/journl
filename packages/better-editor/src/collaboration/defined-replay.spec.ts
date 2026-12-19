import { mergeWrite } from "@acme/better-editor/collaboration/merge-write";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { expect, test } from "vitest";
import { handbook } from "../testing/handbook";

test.each([true, false])(
  "a mention follows a moved callout, move first %s",
  async (moveFirst) => {
    const base = createCollaborativeDocument({
      blocks: [
        { id: "a", props: { tone: "note" }, type: "callout" },
        { id: "b", type: "paragraph" },
      ],
      definition: handbook,
    });
    const ancestor = base.snapshot();
    base.destroy();
    const moved = createCollaborativeDocument({
      definition: handbook,
      update: ancestor,
    });
    const typed = createCollaborativeDocument({
      definition: handbook,
      update: ancestor,
    });
    try {
      const move = moved.edit([
        { afterId: null, id: "a", parentId: "b", type: "move" },
      ]);
      const mention = {
        props: { label: "Ada", userId: "1" },
        type: "mention" as const,
      };
      const paste = typed.edit([
        {
          data: {
            content: [mention],
            props: { tone: "note" },
            type: "callout",
          },
          id: "a",
          type: "update",
        },
      ]);
      if (!move || !paste) throw new Error("Missing fixture updates");
      const options = {
        definition: handbook,
        stale: true,
        state: (moveFirst ? moved : typed).snapshot(),
        structureChanged: moveFirst,
        update: moveFirst ? paste : move,
      };
      await expect(
        mergeWrite({ ...options, ancestor: () => undefined }),
      ).rejects.toMatchObject({ reason: "too-old" });
      const result = await mergeWrite({ ...options, ancestor: () => ancestor });
      expect(result.after).toMatchObject([
        { children: [{ content: [mention], id: "a" }], id: "b" },
      ]);
    } finally {
      moved.destroy();
      typed.destroy();
    }
  },
);

test.each(["b", "c"])(
  "concurrent moves keep equal mentions from both authors when %s saves first",
  async (first) => {
    const source = createCollaborativeDocument({
      blocks: [
        { id: "a", props: { tone: "note" }, type: "callout" },
        { id: "b", type: "paragraph" },
        { id: "c", type: "paragraph" },
      ],
      definition: handbook,
    });
    const ancestor = source.snapshot();
    source.destroy();
    const mention = {
      props: { label: "Ada", userId: "1" },
      type: "mention" as const,
    };
    function write(parentId: string) {
      const peer = createCollaborativeDocument({
        definition: handbook,
        update: ancestor,
      });
      try {
        peer.edit([
          {
            data: {
              content: [mention],
              props: { tone: "note" },
              type: "callout",
            },
            id: "a",
            type: "update",
          },
        ]);
        peer.edit([{ afterId: null, id: "a", parentId, type: "move" }]);
        return peer.snapshot();
      } finally {
        peer.destroy();
      }
    }
    const result = await mergeWrite({
      ancestor: () => ancestor,
      definition: handbook,
      stale: true,
      state: write(first),
      structureChanged: true,
      update: write(first === "b" ? "c" : "b"),
    });
    expect(result.after.flatMap((block) => block.children ?? [])).toMatchObject(
      [{ content: [mention, mention], id: "a" }],
    );
  },
);
