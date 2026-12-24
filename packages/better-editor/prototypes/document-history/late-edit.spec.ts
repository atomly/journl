import { expect, test } from "vitest";
import {
  createCollaborativeDocument,
  createReplica,
  seedCollaborationState,
} from "../../src/engine/collaboration";
import { paragraph } from "../../src/nodes/paragraph";
import { compose } from "../../src/spec/compose";
import { openDocument } from "./client";
import { type DocumentTransport, decodeBytes, encodeBytes } from "./protocol";
import { createServer } from "./server";

const definition = compose(paragraph);
const write = (id: string, content: string) =>
  ({ data: { content, type: "paragraph" }, id, type: "update" }) as const;

function createNote(documentId: string, ids: string[]) {
  const blocks = ids.map((id) => ({
    content: id,
    id,
    type: "paragraph" as const,
  }));
  const state = encodeBytes(seedCollaborationState({ blocks, definition }));
  return { documentId, revision: 0, state };
}

test.each([
  { asked: 1, history: false, saves: 1 },
  { asked: 1, history: false, saves: 100 },
  { asked: 0, history: true, saves: 1 },
  // Older than the kept updates, so history needs the same fallback.
  { asked: 1, history: true, saves: 100 },
])(
  "an edit from $saves saves ago keeps its text in a moved block, history: $history",
  async ({ asked, history, saves }) => {
    const snapshot = createNote("note", ["a", "b"]);
    const { transport } = createServer({ definition, history, snapshot });
    let resent = 0;
    const counted: DocumentTransport = {
      ...transport,
      commit(sent) {
        if (sent.baseState !== undefined) resent++;
        return transport.commit(sent);
      },
    };
    const open = () =>
      // Only an explicit flush sends, so the order below is fixed.
      openDocument({ definition, delay: 1e6, snapshot, transport: counted });
    const late = open();
    const other = open();

    late.edit([write("a", "a, typed offline")]);
    other.edit([{ afterId: "b", id: "a", parentId: null, type: "move" }]);
    await other.flush();
    for (let save = 1; save < saves; save++) {
      other.edit([write("b", `b${save}`)]);
      await other.flush();
    }
    await late.flush();
    await other.flush();

    expect(resent).toBe(asked);
    for (const tab of [late, other])
      expect(tab.blocks()).toMatchObject([
        { id: "b" },
        { content: [{ text: "a, typed offline" }], id: "a" },
      ]);
  },
);

/** A note where `a` moved, and a late edit to `a` sent with another base. */
async function sendWithBase(baseState: string) {
  const snapshot = createNote("note", ["a", "b"]);
  const { stored, transport } = createServer({
    definition,
    history: false,
    snapshot,
  });
  const open = (own: DocumentTransport) =>
    openDocument({ definition, delay: 1e6, snapshot, transport: own });
  const other = open(transport);
  other.edit([
    write("b", "b by someone else"),
    { afterId: "b", id: "a", parentId: null, type: "move" },
  ]);
  await other.flush();
  const before = stored();
  const late = open({
    ...transport,
    commit: (sent) =>
      transport.commit(
        sent.baseState === undefined ? sent : { ...sent, baseState },
      ),
  });
  late.edit([write("a", "a, late")]);
  const outcome = await late.flush().then(
    () => "saved",
    () => "refused",
  );
  return { before, outcome, stored: stored() };
}

test("a damaged base, or one with changes that were never saved, is refused", async () => {
  const unsaved = createCollaborativeDocument({
    definition,
    update: decodeBytes(createNote("note", ["a", "b"]).state),
  });
  unsaved.edit([write("b", "never saved")]);
  for (const baseState of [
    encodeBytes(new Uint8Array([1, 2, 3])),
    encodeBytes(unsaved.snapshot()),
  ]) {
    const { before, outcome, stored } = await sendWithBase(baseState);
    expect(outcome).toBe("refused");
    expect(stored).toBe(before);
  }
});

// New notes all start from the same Yjs client, so a short one looks familiar.
test("the base of another note never costs other people their text", async () => {
  const { stored } = await sendWithBase(createNote("other", ["x"]).state);
  const reader = createReplica({
    definition,
    update: decodeBytes(stored.state),
  });
  expect(reader.blocks().slice(0, 2)).toMatchObject([
    { content: [{ text: "b by someone else" }], id: "b" },
    { content: [{ text: "a" }], id: "a" },
  ]);
});
