// @vitest-environment jsdom

import { expect, test } from "vitest";
import {
  createCollaborativeDocument,
  seedCollaborationState,
} from "../engine/collaboration";
import { handbook } from "../testing/handbook";
import { rebaseOnto } from "./rebase";

type Doc = ReturnType<typeof createCollaborativeDocument<typeof handbook>>;

const seed = (id: string) =>
  seedCollaborationState({
    blocks: [{ id, type: "paragraph" }],
    definition: handbook,
  });
const open = (update: Uint8Array) =>
  createCollaborativeDocument({ definition: handbook, update });
const paragraph = (id: string, content: string) => ({
  content,
  id,
  type: "paragraph" as const,
});
const texts = (doc: Doc) =>
  doc
    .blocks()
    .map((block) =>
      Array.isArray(block.content)
        ? block.content
            .map((item) =>
              typeof item === "string" ? item : "text" in item ? item.text : "",
            )
            .join("")
        : "",
    );

test("text typed on a lost reservation fills an untouched empty target", () => {
  const base = open(seed("mine"));
  const local = open(seed("mine"));
  local.edit([
    { data: paragraph("mine", "Hello"), id: "mine", type: "update" },
  ]);
  const target = open(seed("theirs"));
  const operations = rebaseOnto({
    base: base.blocks(),
    definition: handbook,
    local: local.blocks(),
    target: target.blocks(),
  });
  target.edit(operations);
  expect(target.blocks()).toMatchObject([{ id: "theirs" }]);
  expect(texts(target)).toEqual(["Hello"]);
});

test("both tabs keep their text when the target already has some", () => {
  const base = open(seed("mine"));
  const local = open(seed("mine"));
  local.edit([
    { data: paragraph("mine", "Mine"), id: "mine", type: "update" },
    {
      afterId: "mine",
      block: paragraph("added", "More of mine"),
      parentId: null,
      type: "insert",
    },
  ]);
  const target = open(seed("theirs"));
  target.edit([
    { data: paragraph("theirs", "Theirs"), id: "theirs", type: "update" },
  ]);
  let next = 0;
  target.edit(
    rebaseOnto({
      base: base.blocks(),
      createId: () => `carried-${++next}`,
      definition: handbook,
      local: local.blocks(),
      target: target.blocks(),
    }),
  );
  expect(texts(target)).toEqual(["Theirs", "Mine", "More of mine"]);
  expect(target.blocks().map((block) => block.id)).toEqual([
    "theirs",
    "carried-1",
    "carried-2",
  ]);
});

test("edits to a document that became something else carry only what changed, with new IDs", () => {
  const blocks = [
    paragraph("kept", "Kept as it was"),
    paragraph("edited", "Before"),
    paragraph("removed", "Removed"),
  ];
  const old = createCollaborativeDocument({ blocks, definition: handbook });
  const base = open(old.snapshot());
  old.edit([
    { data: paragraph("edited", "After"), id: "edited", type: "update" },
    { id: "removed", type: "remove" },
    {
      afterId: "edited",
      block: {
        children: [paragraph("child", "Nested")],
        ...paragraph("new", "New"),
      },
      parentId: null,
      type: "insert",
    },
  ]);
  const target = open(seed("fresh"));
  target.edit(
    rebaseOnto({
      base: base.blocks(),
      definition: handbook,
      local: old.blocks(),
      target: target.blocks(),
    }),
  );
  expect(texts(target)).toEqual(["After", "New"]);
  const ids = new Set(target.blocks().map((block) => block.id));
  for (const id of ["edited", "new", "child", "removed"])
    expect(ids.has(id)).toBe(false);
  expect(target.blocks()[1]?.children).toMatchObject([
    { content: [{ text: "Nested" }] },
  ]);
});

test("nothing typed means nothing to carry", () => {
  const base = open(seed("mine"));
  expect(
    rebaseOnto({
      base: base.blocks(),
      definition: handbook,
      local: base.blocks(),
      target: open(seed("theirs")).blocks(),
    }),
  ).toEqual([]);
});
