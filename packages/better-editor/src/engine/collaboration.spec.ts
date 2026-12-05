// @vitest-environment jsdom
import { parseBlock } from "@acme/document";
import { expect, test, vi } from "vitest";
import { createCollaborativeDocument } from "./collaboration";
import { createDocumentEditor } from "./editor";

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
