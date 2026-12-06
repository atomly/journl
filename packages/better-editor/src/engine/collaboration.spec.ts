// @vitest-environment jsdom
import { parseBlock } from "@acme/document";
import { expect, test, vi } from "vitest";
import {
  createCollaborativeDocument,
  diffCollaborationSnapshots,
} from "./collaboration";
import { createDocumentEditor } from "./editor";

test("a snapshot delta carries deletions and can be applied twice", () => {
  const server = createCollaborativeDocument({
    blocks: [
      parseBlock({ content: "Remove me", id: "removed", type: "paragraph" }),
      parseBlock({ content: "Keep me", id: "kept", type: "paragraph" }),
    ],
  });
  const before = server.snapshot();
  const reader = createCollaborativeDocument({ update: before });
  try {
    server.edit([{ id: "removed", type: "remove" }]);
    const update = diffCollaborationSnapshots(before, server.snapshot());
    reader.applyUpdate(update);
    reader.applyUpdate(update);
    expect(reader.blocks()).toEqual([
      expect.objectContaining({
        content: [expect.objectContaining({ text: "Keep me" })],
        id: "kept",
      }),
    ]);
  } finally {
    reader.destroy();
    server.destroy();
  }
});

test("two editors merge concurrent typing in one block and keep local Undo separate", () => {
  const block = parseBlock({
    content: "Hello world",
    id: "paragraph",
    type: "paragraph",
  });
  const server = createCollaborativeDocument({ blocks: [block] });
  const a = createCollaborativeDocument({ update: server.snapshot() });
  const b = createCollaborativeDocument({ update: server.snapshot() });
  const onCommit = vi.fn();
  const mount = (shared: typeof a) =>
    createDocumentEditor({
      element: document.createElement("div"),
      extensions: [shared.extension],
      initialBlocks: undefined,
      onCommit,
      resolveUrl: async () => ({ items: [] }),
    });
  const first = mount(a);
  const second = mount(b);
  try {
    first.commands.insertContentAt(2, "Well, ");
    second.commands.insertContentAt(13, "!");
    server.applyUpdate(a.updateSince(server.stateVector()));
    server.applyUpdate(b.updateSince(server.stateVector()));
    a.applyUpdate(server.updateSince(a.stateVector()));
    b.applyUpdate(server.updateSince(b.stateVector()));
    expect(first.state.doc.textContent).toBe("Well, Hello world!");
    expect(second.state.doc.textContent).toBe("Well, Hello world!");
    expect(server.blocks()[0]?.id).toBe(block.id);
    expect(onCommit).not.toHaveBeenCalled();
    expect(first.commands.undo()).toBe(true);
    expect(first.state.doc.textContent).toBe("Hello world!");
  } finally {
    first.destroy();
    second.destroy();
    a.destroy();
    b.destroy();
    server.destroy();
  }
});

test("concurrent first keystrokes in an empty paragraph share one text node", () => {
  const server = createCollaborativeDocument({
    blocks: [parseBlock({ id: "empty", type: "paragraph" })],
  });
  const snapshot = server.snapshot();
  const a = createCollaborativeDocument({ update: snapshot });
  const b = createCollaborativeDocument({ update: snapshot });
  const mount = (shared: typeof a) =>
    createDocumentEditor({
      element: document.createElement("div"),
      extensions: [shared.extension],
      initialBlocks: undefined,
      resolveUrl: async () => ({ items: [] }),
    });
  const first = mount(a);
  const second = mount(b);
  try {
    first.commands.insertContentAt(2, "A");
    second.commands.insertContentAt(2, "B");
    const base = server.stateVector();
    server.applyUpdate(a.updateSince(base));
    server.applyUpdate(b.updateSince(base));

    // Keep typing on the second client before it learns about the first one.
    second.commands.insertContentAt(3, "C");
    server.applyUpdate(b.updateSince(server.stateVector()));
    a.applyUpdate(server.updateSince(a.stateVector()));
    b.applyUpdate(server.updateSince(b.stateVector()));
    const actual = first.state.doc.textContent;
    expect(actual).toMatch(/^(ABC|BCA)$/);
    expect(second.state.doc.textContent).toBe(actual);
  } finally {
    first.destroy();
    second.destroy();
    a.destroy();
    b.destroy();
    server.destroy();
  }
});
