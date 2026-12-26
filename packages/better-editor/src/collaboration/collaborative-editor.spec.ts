// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { connectDocument } from "../testing/connected-documents";
import { testDocument } from "../testing/contract";
import { createDevice } from "../testing/memory-storage";
import {
  createCollaborativeDocument,
  editsStateOf,
} from "./collaborative-document";
import { createCollaborativeEditor } from "./collaborative-editor";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const settle = () => vi.advanceTimersByTimeAsync(60_000);

function setUp() {
  const { connect, snapshot } = connectDocument("a");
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
  /** Someone else saves this text. */
  const save = async (content: string) => {
    other.edit([
      { data: { content, type: "paragraph" }, id: "a", type: "update" },
    ]);
    await other.saveNow();
    await settle();
  };
  return { network, open, save, storage };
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
  expect(editsStateOf(storage).unsaved).toBe(true);
  editor.destroy();
  await settle();
  expect(editsStateOf(storage)).toEqual({ unsaved: false });
});

test("an editor takes no more typing once its edits were discarded", async () => {
  const { network, open, storage } = setUp();
  const editor = open();
  network.refuse = "refused";
  editor.commands.insertContentAt(2, "Bad ");
  await settle();
  expect(editor.isEditable).toBe(true);
  await editsStateOf(storage).error?.discard();
  expect(editor.isEditable).toBe(false);

  network.refuse = undefined;
  const again = open();
  expect(again.isEditable).toBe(true);
  expect(again.state.doc.textContent).toBe("a");
  again.commands.insertContentAt(2, "Good ");
  await settle();
  expect(editsStateOf(storage)).toEqual({ unsaved: false });
  editor.destroy();
  again.destroy();
});
