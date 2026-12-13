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

test("a follow-up edit uses its committed parent even if SSE beats the receipt", async () => {
  const server = createCollaborativeDocument({
    blocks: [parseBlock({ id: "body", type: "paragraph" })],
  });
  let revision = 0;
  let events!: SessionEvents;
  const bases: number[] = [];
  const reads: number[] = [];
  const session = openCollaborationSession({
    async catchUp({ vector, revision: known }) {
      reads.push(known);
      return {
        revision,
        update: vector ? server.updateSince(vector) : server.snapshot(),
      };
    },
    async commit(write) {
      if (write.kind !== "update") throw new Error("Unexpected command");
      bases.push(write.base);
      server.applyUpdate(write.update);
      const accepted = ++revision;
      if (accepted === 1) {
        await Promise.resolve();
        events.revision({
          guardedRevision: 0,
          revision: accepted,
          update: write.update,
        });
      }
      if (accepted === 3) {
        server.edit([
          {
            afterId: "body",
            block: {
              content: "Server addition",
              id: "added",
              type: "paragraph",
            },
            parentId: null,
            type: "insert",
          },
        ]);
      }
      return { appliedAsSent: accepted === 2, revision: accepted };
    },
    subscribe(listener) {
      events = listener;
      events.connection(true);
      return () => {};
    },
  });
  await session.flush();
  const editor = createDocumentEditor({
    element: document.createElement("div"),
    extensions: [session.document.extension],
    initialBlocks: undefined,
    resolveUrl: async () => ({ items: [] }),
  });
  try {
    editor.commands.insertContentAt(2, "A");
    const pending = session.flush();
    editor.commands.insertContentAt(3, "B");
    await pending;
    expect(bases).toEqual([0, 1]);
    expect(editor.state.doc.textContent).toBe("AB");
    // The first update arrived by SSE and the second was accepted as sent.
    expect(reads).toEqual([-1]);
    editor.commands.insertContentAt(4, "C");
    await session.flush();
    expect(reads).toEqual([-1, 2]);
    expect(editor.state.doc.textContent).toBe("ABCServer addition");
  } finally {
    editor.destroy();
    session.close();
    server.destroy();
  }
});

test("a remote edit speeds up a queued write, but local echoes and old edits do not", async () => {
  const server = createCollaborativeDocument({
    blocks: [parseBlock({ id: "body", type: "paragraph" })],
  });
  let revision = 0;
  let events!: SessionEvents;
  const session = openCollaborationSession({
    async catchUp({ vector }) {
      return {
        revision,
        update: vector ? server.updateSince(vector) : server.snapshot(),
      };
    },
    async commit(write) {
      if (write.kind !== "update") throw new Error("Unexpected command");
      server.applyUpdate(write.update);
      events.revision({
        guardedRevision: 0,
        revision: ++revision,
        update: write.update,
      });
      return { revision };
    },
    subscribe(listener) {
      events = listener;
      return () => {};
    },
  });
  await session.flush();
  const editor = createDocumentEditor({
    element: document.createElement("div"),
    extensions: [session.document.extension],
    initialBlocks: undefined,
    resolveUrl: async () => ({ items: [] }),
  });
  vi.useFakeTimers();
  try {
    editor.commands.insertContentAt(2, "a");
    await vi.advanceTimersByTimeAsync(120);
    editor.commands.insertContentAt(3, "b");
    await vi.advanceTimersByTimeAsync(40);
    expect(revision).toBe(1);
    const update = server.edit([
      {
        afterId: "body",
        block: { content: "Peer", id: "peer", type: "paragraph" },
        parentId: null,
        type: "insert",
      },
    ]);
    if (!update) throw new Error("Missing remote insert");
    events.revision({ guardedRevision: 0, revision: ++revision, update });
    await vi.advanceTimersByTimeAsync(10);
    expect(revision).toBe(3);
    expect(editor.state.doc.textContent).toBe("abPeer");
    editor.commands.insertContentAt(4, "c");
    await vi.advanceTimersByTimeAsync(40);
    expect(revision).toBe(4);
    await vi.advanceTimersByTimeAsync(11_000);
    editor.commands.insertContentAt(5, "d");
    await vi.advanceTimersByTimeAsync(40);
    expect(revision).toBe(4);
    await vi.advanceTimersByTimeAsync(80);
    expect(revision).toBe(5);
  } finally {
    vi.useRealTimers();
    editor.destroy();
    session.close();
    server.destroy();
  }
});

test("a revision gap causes one read even when the server is behind, and disconnects do not start polling", async () => {
  const server = createCollaborativeDocument({
    blocks: [parseBlock({ id: "body", type: "paragraph" })],
  });
  let events!: SessionEvents;
  const reads: number[] = [];
  vi.useFakeTimers();
  const session = openCollaborationSession({
    async catchUp({ revision }) {
      reads.push(revision);
      return { revision: 1, update: server.snapshot() };
    },
    async commit() {
      throw new Error("Unexpected write");
    },
    subscribe(listener) {
      events = listener;
      return () => {};
    },
  });
  try {
    events.connection(true);
    await vi.advanceTimersByTimeAsync(0);
    events.revision({ revision: 3 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reads).toEqual([-1, 1]);
    expect(session.revision).toBe(1);
    events.connection(false);
    await vi.advanceTimersByTimeAsync(60_000);
    // Check access once after losing the connection.
    expect(reads).toEqual([-1, 1, 1]);
  } finally {
    session.close();
    server.destroy();
    vi.useRealTimers();
  }
});
