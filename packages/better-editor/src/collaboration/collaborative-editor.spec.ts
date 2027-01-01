// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { selectBlocks } from "../engine/block-selection";
import { selectedBlocks } from "../engine/commands";
import { connectDocument } from "../testing/connected-documents";
import { parseBlock, testDocument } from "../testing/contract";
import { createDevice } from "../testing/memory-storage";
import {
  createCollaborativeDocument,
  saveStateOf,
} from "./collaborative-document";
import { createCollaborativeEditor } from "./collaborative-editor";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const settle = () => vi.advanceTimersByTimeAsync(60_000);

function setUp(...ids: string[]) {
  const { connect, snapshot } = connectDocument("a", ...ids);
  const { network, transport } = connect();
  const storage = createDevice().openTab();
  const open = () => {
    const document = createCollaborativeDocument({
      definition: testDocument,
      snapshot,
      storage,
      transport,
    });
    const element = window.document.createElement("div");
    return createCollaborativeEditor({ document, element });
  };
  const other = createCollaborativeDocument({
    definition: testDocument,
    snapshot,
    transport: connect().transport,
  });
  /** Someone else saves these changes. */
  const change = async (...operations: Parameters<typeof other.edit>[0]) => {
    other.edit(operations);
    await other.saveNow();
    await settle();
  };
  /** Someone else saves this text. */
  const save = (content: string) =>
    change({ data: { content, type: "paragraph" }, id: "a", type: "update" });
  return { change, network, open, save, storage };
}

test("an editor follows other writers until it is destroyed", async () => {
  const { open, save } = setUp();
  const editor = open();
  await save("Theirs");
  expect(editor.state.doc.textContent).toBe("Theirs");
  editor.destroy();
  await save("Later");

  // Nobody followed the document, so it still has what was shown last.
  const again = open();
  expect(again.state.doc.textContent).toBe("Theirs");
  await settle();
  expect(again.state.doc.textContent).toBe("Later");
  again.destroy();
});

test("edits are still saved after the editor is destroyed", async () => {
  const { open, storage } = setUp();
  const editor = open();
  editor.commands.insertContentAt(2, "My ");
  expect(saveStateOf(storage).unsaved).toBe(true);
  editor.destroy();
  await settle();
  expect(saveStateOf(storage)).toEqual({ unsaved: false });
});

test("an editor takes no more typing once its edits were discarded", async () => {
  const { network, open, storage } = setUp();
  const editor = open();
  network.refuse = "refused";
  editor.commands.insertContentAt(2, "Bad ");
  await settle();
  expect(editor.isEditable).toBe(true);
  await saveStateOf(storage).error?.discard();
  expect(editor.isEditable).toBe(false);

  network.refuse = undefined;
  const again = open();
  expect(again.isEditable).toBe(true);
  expect(again.state.doc.textContent).toBe("a");
  again.commands.insertContentAt(2, "Good ");
  await settle();
  expect(saveStateOf(storage)).toEqual({ unsaved: false });
  editor.destroy();
  again.destroy();
});

test.each([
  { afterId: null, parentId: null, selected: ["b", "c"], where: "at the top" },
  { afterId: "a", parentId: null, selected: ["b", "c"], where: "right above" },
  { afterId: "c", parentId: null, selected: ["b", "c"], where: "right below" },
  // A box over the same blocks would take it too.
  {
    afterId: "b",
    parentId: null,
    selected: ["b", "new", "c"],
    where: "between",
  },
  {
    afterId: null,
    parentId: "c",
    selected: ["b", "c"],
    where: "inside the last of",
  },
])(
  "a block that someone else adds $where the selected ones",
  async ({ afterId, parentId, selected }) => {
    const { change, open } = setUp("b", "c", "d");
    const editor = open();
    editor.view.dispatch(selectBlocks(editor.state, "b", "c"));
    await change({
      afterId,
      block: parseBlock({ content: "new", id: "new", type: "paragraph" }),
      parentId,
      type: "insert",
    });
    expect(selectedBlocks(editor.state).map(({ id }) => id)).toEqual(selected);
    editor.destroy();
  },
);

test("a block that someone else adds below the only selected one stays out", async () => {
  const { change, open } = setUp("b");
  const editor = open();
  editor.view.dispatch(selectBlocks(editor.state, "a", "a"));
  await change({
    afterId: "a",
    block: parseBlock({ content: "new", id: "new", type: "paragraph" }),
    parentId: null,
    type: "insert",
  });
  expect(selectedBlocks(editor.state).map(({ id }) => id)).toEqual(["a"]);
  editor.destroy();
});
