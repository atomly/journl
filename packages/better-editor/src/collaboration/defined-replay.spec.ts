import { mergeWrite } from "@acme/better-editor/collaboration/merge-write";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { paragraph } from "@acme/better-editor/nodes/paragraph";
import { table } from "@acme/better-editor/nodes/table";
import { compose } from "@acme/better-editor/spec/compose";
import type { TableOf } from "@acme/better-editor/spec/types";
import { expect, test } from "vitest";
import { handbook } from "../testing/handbook";
import { tableCells } from "../testing/table";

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

test.each([true, false])(
  "a moved table keeps concurrent typing and cell styles, style first %s",
  async (styleFirst) => {
    const definition = compose(paragraph, table);
    type Grid = TableOf<typeof definition>;
    const grid = (cells: Grid["rows"][number]["cells"]): Grid => ({
      rows: [{ cells }],
      type: "tableContent",
    });
    const source = createCollaborativeDocument({
      blocks: [
        { content: "Intro", id: "p", type: "paragraph" },
        { content: grid(tableCells("one", "two")), id: "grid", type: "table" },
      ],
      definition,
    });
    const ancestor = source.snapshot();
    source.destroy();
    const styled = createCollaborativeDocument({
      definition,
      update: ancestor,
    });
    const typed = createCollaborativeDocument({ definition, update: ancestor });
    try {
      const props = { backgroundColor: "blue" };
      const content = grid([
        { content: "one", props, type: "tableCell" },
        { content: "two", props, type: "tableCell" },
      ]);
      // Moving the table forces the server to reconcile both versions by block ID.
      const style = styled.edit([
        { data: { content, type: "table" }, id: "grid", type: "update" },
        { afterId: null, id: "grid", parentId: "p", type: "move" },
      ]);
      const typing = typed.edit([
        {
          data: { content: grid(tableCells("one!", "two")), type: "table" },
          id: "grid",
          type: "update",
        },
      ]);
      if (!style || !typing) throw new Error("Missing table updates");
      const result = await mergeWrite({
        ancestor: () => ancestor,
        definition,
        stale: true,
        state: (styleFirst ? styled : typed).snapshot(),
        structureChanged: styleFirst,
        update: styleFirst ? typing : style,
      });
      const cells = [
        { content: [{ text: "one!" }], props, type: "tableCell" },
        { content: [{ text: "two" }], props, type: "tableCell" },
      ];
      expect(result.after[0]?.children?.[0]).toMatchObject({
        content: { rows: [{ cells }] },
        id: "grid",
      });
    } finally {
      typed.destroy();
      styled.destroy();
    }
  },
);
