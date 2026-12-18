// @vitest-environment jsdom
import { parseBlock } from "@acme/document";
import { expect, test, vi } from "vitest";
import { createCollaborativeDocument } from "../engine/collaboration";
import { createDocumentEditor } from "../engine/editor";
import { mergeWrite } from "./merge-write";
import {
  openCollaborationSession,
  type SessionEvents,
  type SessionWrite,
} from "./session";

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

test("a peer deletion cannot erase unsaved text after a rejected write", async () => {
  const server = createCollaborativeDocument({
    blocks: ["first", "second"].map((id) =>
      parseBlock({ content: id, id, type: "paragraph" }),
    ),
  });
  let events!: SessionEvents;
  const session = openCollaborationSession({
    async catchUp() {
      return { revision: 0, update: server.snapshot() };
    },
    classifyError: () => "blocked",
    async commit() {
      throw new Error("Block deleted");
    },
    subscribe(listener) {
      events = listener;
      return () => {};
    },
  });
  try {
    await session.flush();
    session.document.edit([
      {
        data: { content: "Unsaved text", type: "paragraph" },
        id: "first",
        type: "update",
      },
    ]);
    const update = server.edit([{ id: "first", type: "remove" }]);
    if (!update) throw new Error("Missing deletion");
    events.revision({ guardedRevision: 1, revision: 1, update });
    await session.flush();
    expect(session.document.blocks()[0]).toMatchObject({
      content: [{ text: "Unsaved text" }],
      id: "first",
    });
  } finally {
    session.close();
    server.destroy();
  }
});

test("a paused session keeps its edits and sends the same write once resumed", async () => {
  const server = createCollaborativeDocument({
    blocks: [parseBlock({ content: "Saved", id: "body", type: "paragraph" })],
  });
  let revision = 0;
  let refused = false;
  let subscriptions = 0;
  const writes: SessionWrite[] = [];
  const statuses: string[] = [];
  const onError = vi.fn();
  const session = openCollaborationSession({
    async catchUp({ vector }) {
      return {
        revision,
        update: vector ? server.updateSince(vector) : server.snapshot(),
      };
    },
    classifyError: () => "pause",
    async commit(write) {
      writes.push(write);
      if (refused) throw new Error("Signed out");
      server.applyUpdate(write.update);
      return { revision: ++revision };
    },
    onError,
    onStatus: (status) => statuses.push(status),
    subscribe() {
      subscriptions++;
      return () => {
        subscriptions--;
      };
    },
  });
  const type = (content: string) =>
    session.document.edit([
      { data: { content, type: "paragraph" }, id: "body", type: "update" },
    ]);
  try {
    await session.flush();
    refused = true;
    type("Typed after the pause");
    await session.flush();
    expect(statuses.at(-1)).toBe("paused");
    expect(subscriptions).toBe(0);

    // Nothing but the caller ends the pause.
    for (const event of ["focus", "offline", "online"])
      window.dispatchEvent(new Event(event));
    expect(await session.flush()).toBeUndefined();
    expect(statuses.at(-1)).toBe("paused");
    expect(writes).toHaveLength(1);

    refused = false;
    session.resume();
    await session.flush();
    expect(statuses.at(-1)).toBe("ready");
    expect(subscriptions).toBe(1);
    expect(writes).toHaveLength(2);
    expect(writes[1]?.id).toBe(writes[0]?.id);
    expect(server.blocks()).toMatchObject([
      { content: [{ text: "Typed after the pause" }] },
    ]);
    expect(onError).not.toHaveBeenCalled();
  } finally {
    session.close();
    server.destroy();
  }
});

test.each(["commit", "catch-up"])(
  "typing during %s keeps the dependencies of a late edit across a guarded revision",
  async (phase) => {
    const server = createCollaborativeDocument({
      blocks: ["A", "B"].map((id) =>
        parseBlock({ content: id, id, type: "paragraph" }),
      ),
    });
    const baseline = server.snapshot();
    let revision = 0;
    /** Saved state at each revision, as the server keeps it. */
    const states = new Map([[0, baseline]]);
    const writes: SessionWrite[] = [];
    const session = openCollaborationSession({
      async catchUp({ vector }) {
        if (phase === "catch-up" && revision === 2) type("B12");
        return {
          guardedRevision: revision ? 1 : 0,
          revision,
          update: vector ? server.updateSince(vector) : baseline,
        };
      },
      classifyError: () => "blocked",
      async commit(write) {
        writes.push(write);
        if (phase === "commit" && revision === 1) type("B12");
        // Every edit must apply to the saved state it was typed on.
        const start = states.get(write.base);
        if (!start) throw new Error("Unknown base");
        const check = createCollaborativeDocument({ update: start });
        try {
          check.applyUpdate(write.update);
        } finally {
          check.destroy();
        }
        server.applyUpdate(write.update);
        states.set(++revision, server.snapshot());
        return { revision };
      },
      subscribe: () => () => {},
    });
    function type(content: string) {
      session.document.edit([
        { data: { content, type: "paragraph" }, id: "B", type: "update" },
      ]);
    }
    try {
      await session.flush();
      server.edit([
        {
          data: { content: "Rewritten", type: "paragraph" },
          id: "A",
          type: "update",
        },
      ]);
      states.set(++revision, server.snapshot());
      type("B1");
      await session.flush();
      expect(server.blocks()).toMatchObject([
        { content: [{ text: "Rewritten" }] },
        { content: [{ text: "B12" }] },
      ]);
      expect(session.document.blocks()).toEqual(server.blocks());
      // The tab merged the rewrite with its unsent typing, so the second write
      // starts from the newest saved revision and repeats nothing.
      const [first, second] = writes;
      expect(writes).toHaveLength(2);
      expect(first).toMatchObject({ base: 0 });
      expect(first?.resumes).toBeUndefined();
      expect(second).toMatchObject({ base: 2 });
      expect(second?.resumes).toBeUndefined();
    } finally {
      session.close();
      server.destroy();
    }
  },
);

test("steady typing in a block someone removed keeps saving past the server's retained history", async () => {
  // Like Journl's server: writes merge with mergeWrite, and only the states of
  // the most recent revisions are kept for merging late edits.
  const retained = 4;
  let state = createCollaborativeDocument({
    blocks: [
      parseBlock({ content: "Other", id: "other", type: "paragraph" }),
      parseBlock({ content: "Shared", id: "kept", type: "paragraph" }),
    ],
  }).snapshot();
  let revision = 0;
  let structureRevision = 0;
  const states = new Map([[0, state]]);
  const save = (next: Uint8Array, structural: boolean) => {
    state = next;
    revision++;
    if (structural) structureRevision = revision;
    states.set(revision, state);
    states.delete(revision - retained);
  };
  const keys = "typing on";
  let typed = 0;
  let type = () => {};
  const failures: unknown[] = [];
  const session = openCollaborationSession({
    async catchUp({ revision: known, vector }) {
      const saved = createCollaborativeDocument({ update: state });
      try {
        return {
          guardedRevision: structureRevision,
          revision,
          update:
            known === revision
              ? undefined
              : vector
                ? saved.updateSince(vector)
                : state,
        };
      } finally {
        saved.destroy();
      }
    },
    async commit(write) {
      if (typed === 1 && revision === 0) {
        // Someone removes the block while the first letter is on its way.
        const other = createCollaborativeDocument({ update: state });
        other.edit([{ id: "kept", type: "remove" }]);
        save(other.snapshot(), true);
        other.destroy();
      }
      const merged = await mergeWrite({
        ancestor: () => states.get(write.base),
        resumes: write.resumes,
        stale: write.base < revision,
        state,
        structureChanged: write.base < structureRevision,
        update: write.update,
      });
      const appliedAsSent = write.base === revision && !merged.repaired;
      save(merged.state, merged.structural);
      // The next letter is typed before this receipt arrives.
      type();
      return { appliedAsSent, revision };
    },
    onError: (error) => failures.push(error),
    subscribe: () => () => {},
  });
  await session.flush();
  const editor = createDocumentEditor({
    element: document.createElement("div"),
    extensions: [session.document.extension],
    initialBlocks: undefined,
    resolveUrl: async () => ({ items: [] }),
  });
  try {
    let end = 0;
    editor.state.doc.descendants((node, position) => {
      if (node.isText && node.text === "Shared") end = position + 6;
    });
    editor.commands.setTextSelection(end);
    type = () => {
      const key = keys[typed];
      if (!key) return;
      typed++;
      editor.commands.insertContent(key);
    };
    type();
    await vi.waitFor(
      async () => {
        expect(typed).toBe(keys.length);
        expect(await session.flush()).toBe(revision);
      },
      { timeout: 5000 },
    );
    expect(failures).toEqual([]);
    expect(revision).toBeGreaterThan(retained + 2);
    const saved = createCollaborativeDocument({ update: state });
    expect(saved.blocks()).toMatchObject([
      { content: [{ text: "Other" }] },
      { content: [{ text: keys }] },
    ]);
    saved.destroy();
    expect(editor.state.doc.textContent).toBe(`Other${keys}`);
  } finally {
    editor.destroy();
    session.close();
  }
});
