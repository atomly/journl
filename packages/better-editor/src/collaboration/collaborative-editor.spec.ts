// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { selectedBlocks } from "../engine/commands";
import { blockAt } from "../engine/identity";
import { BlockSelection } from "../engine/selection";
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

type Editor = ReturnType<typeof createCollaborativeEditor>;
type Direction = "down" | "up";

/** Select blocks from the first to the last one, or the other way round. */
function selectFrom(
  { state, view }: Editor,
  direction: Direction,
  [first, last]: [string, string],
) {
  const start = blockAt(state.doc, first).pos;
  const { node, pos } = blockAt(state.doc, last);
  const ends = [start, pos + node.nodeSize] as const;
  const [anchor, head] = direction === "up" ? [ends[1], ends[0]] : ends;
  view.dispatch(
    state.tr.setSelection(BlockSelection.create(state.doc, anchor, head)),
  );
}

/** What is selected, and in which direction. */
function selectionOf({ state }: Editor) {
  const { anchor, head } = state.selection;
  return {
    direction: anchor > head ? "up" : "down",
    ids: selectedBlocks(state).map(({ id }) => id),
  };
}

describe.each<Direction>(["down", "up"])("blocks selected %s", (direction) => {
  test.each([
    {
      afterId: null,
      parentId: null,
      selected: ["b", "c"],
      where: "at the top",
    },
    {
      afterId: "a",
      parentId: null,
      selected: ["b", "c"],
      where: "right above",
    },
    {
      afterId: "c",
      parentId: null,
      selected: ["b", "c"],
      where: "right below",
    },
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
      selectFrom(editor, direction, ["b", "c"]);
      await change({
        afterId,
        block: parseBlock({ content: "new", id: "new", type: "paragraph" }),
        parentId,
        type: "insert",
      });
      expect(selectionOf(editor)).toEqual({ direction, ids: selected });
      editor.destroy();
    },
  );

  test("a block that someone else adds below the only selected one stays out", async () => {
    const { change, open } = setUp("b");
    const editor = open();
    selectFrom(editor, direction, ["a", "a"]);
    await change({
      afterId: "a",
      block: parseBlock({ content: "new", id: "new", type: "paragraph" }),
      parentId: null,
      type: "insert",
    });
    expect(selectionOf(editor)).toEqual({ direction, ids: ["a"] });
    editor.destroy();
  });

  test.each([
    { id: "b", selected: ["c", "d"], which: "first" },
    { id: "d", selected: ["b", "c"], which: "last" },
  ])(
    "the rest stays selected when someone else removes the $which one",
    async ({ id, selected }) => {
      const { change, open } = setUp("b", "c", "d", "e");
      const editor = open();
      selectFrom(editor, direction, ["b", "d"]);
      await change({ id, type: "remove" });
      expect(selectionOf(editor)).toEqual({ direction, ids: selected });
      editor.destroy();
    },
  );
});
