// @vitest-environment jsdom

import * as YTiptap from "@tiptap/y-tiptap";
import { expect, test, vi } from "vitest";
import { createCollaborativeDocument } from "../engine/collaboration";
import { handbook } from "../testing/handbook";
import { openCollaborationSession, type SessionEvents } from "./session";

// Count full-document reads without changing them.
vi.mock("@tiptap/y-tiptap", { spy: true });

test("streamed revisions do not reread the document", async () => {
  const server = createCollaborativeDocument({
    blocks: Array.from({ length: 20 }, (_, index) => ({
      content: `Paragraph ${index}`,
      id: `b${index}`,
      type: "paragraph" as const,
    })),
    definition: handbook,
  });
  let revision = 0;
  let events: SessionEvents | undefined;
  const session = openCollaborationSession({
    async catchUp({ vector }) {
      return {
        revision,
        update: vector ? server.updateSince(vector) : server.snapshot(),
      };
    },
    async commit() {
      throw new Error("Nothing is typed in this test");
    },
    definition: handbook,
    subscribe(listener) {
      events = listener;
      listener.connection(true);
      return () => {};
    },
  });
  const streamed = () => {
    const before = server.stateVector();
    server.edit([
      {
        data: { content: `Edit ${revision}`, type: "paragraph" },
        id: "b3",
        type: "update",
      },
    ]);
    return { revision: ++revision, update: server.updateSince(before) };
  };
  try {
    await session.flush();
    const [first, second, third] = [streamed(), streamed(), streamed()];
    if (!first || !second || !third) throw new Error("Missing updates");
    const reads = vi.mocked(YTiptap.initProseMirrorDoc);
    reads.mockClear();
    // The shown copy prepared its check while catching up. The saved copy
    // has no editor, so it needs no check of its own.
    events?.revision(first);
    events?.revision(second);
    events?.revision(third);
    expect(reads).not.toHaveBeenCalled();
    expect(JSON.stringify(session.document.blocks())).toContain(
      `Edit ${third.revision - 1}`,
    );
  } finally {
    session.close();
    server.destroy();
  }
});
