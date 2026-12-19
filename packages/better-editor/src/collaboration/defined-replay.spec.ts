import { expect, test } from "vitest";
import { createCollaborativeDocument } from "../engine/collaboration";
import { handbook } from "../testing/handbook";
import { mergeWrite } from "./merge-write";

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
