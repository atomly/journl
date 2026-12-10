// @vitest-environment jsdom
import { parseBlock } from "@acme/document";
import { expect, test, vi } from "vitest";
import { createCollaborativeDocument } from "../engine/collaboration";
import { createDocumentEditor } from "../engine/editor";
import { openCollaborationSession, type SessionEvents } from "./session";

test("independent consumers converge after concurrent writes and a missed notification", async () => {
  const server = createCollaborativeDocument({
    blocks: [parseBlock({ id: "body", type: "paragraph" })],
  });
  let revision = 0;
  const listeners = new Set<SessionEvents>();
  const open = () =>
    openCollaborationSession({
      async catchUp({ vector }) {
        return {
          revision,
          update: vector ? server.updateSince(vector) : server.snapshot(),
        };
      },
      async commit(write) {
        if (write.kind !== "update") throw new Error("Unexpected command");
        server.applyUpdate(write.update);
        return { revision: ++revision };
      },
      subscribe(events) {
        listeners.add(events);
        return () => listeners.delete(events);
      },
    });

  const a = open();
  const b = open();
  const mount = (session: typeof a) =>
    createDocumentEditor({
      element: document.createElement("div"),
      extensions: [session.document.extension],
      initialBlocks: undefined,
      resolveUrl: async () => ({ items: [] }),
    });
  await Promise.all([a.flush(), b.flush()]);
  const first = mount(a);
  const second = mount(b);
  try {
    first.commands.insertContentAt(2, "A");
    second.commands.insertContentAt(2, "B");
    await Promise.all([a.flush(), b.flush()]);
    // The transport dropped both commit notifications. Only the latest revision arrives.
    for (const listener of listeners) listener.revision({ revision });
    await vi.waitFor(() => {
      expect(first.state.doc.textContent).toMatch(/^(AB|BA)$/);
      expect(second.state.doc.textContent).toBe(first.state.doc.textContent);
    });
    first.commands.insertContentAt(2, "1");
    await a.flush();
    first.commands.insertContentAt(2, "2");
    await a.flush();
    expect(second.state.doc.textContent).not.toContain("1");
    for (const listener of listeners) listener.revision({ revision });
    await vi.waitFor(() =>
      expect(second.state.doc.textContent).toBe(first.state.doc.textContent),
    );
    expect(second.state.doc.textContent).toContain("21");
  } finally {
    first.destroy();
    second.destroy();
    a.close();
    b.close();
    server.destroy();
  }
});
