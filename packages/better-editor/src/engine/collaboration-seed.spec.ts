// @vitest-environment jsdom

import { expect, test } from "vitest";
import { handbook } from "../testing/handbook";
import {
  createCollaborativeDocument,
  seedCollaborationState,
} from "./collaboration";
import { createCollaborativeEditor } from "./editor";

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

test("seeding the same blocks gives the same bytes, and the copies merge first keystrokes", () => {
  expect(seed("intro")).toEqual(seed("intro"));
  expect(seed("intro")).not.toEqual(seed("other"));

  // A browser and the server seed separately. Two tabs type at once.
  const server = open(seed("intro"));
  const tabs = [open(seed("intro")), open(seed("intro"))];
  const editors = tabs.map((doc) =>
    createCollaborativeEditor({
      document: doc,
      element: document.createElement("div"),
      extensions: [],
    }),
  );
  try {
    editors[0]?.commands.insertContentAt(2, "A");
    editors[1]?.commands.insertContentAt(2, "B");
    for (const doc of tabs) server.applyUpdate(doc.snapshot());
    expect(server.blocks()).toHaveLength(1);
    expect(texts(server)[0]).toMatch(/^(AB|BA)$/);
  } finally {
    for (const editor of editors) editor.destroy();
    for (const doc of [server, ...tabs]) doc.destroy();
  }
});

test("a replica opened from a seed edits as its own client", () => {
  const first = open(seed("intro"));
  const second = open(seed("intro"));
  first.edit([
    { data: paragraph("intro", "One"), id: "intro", type: "update" },
  ]);
  second.edit([
    { data: paragraph("intro", "Two"), id: "intro", type: "update" },
  ]);
  // Had both written as the seed's client, these updates would collide.
  first.applyUpdate(second.snapshot());
  second.applyUpdate(first.snapshot());
  expect(first.blocks()).toEqual(second.blocks());
});
