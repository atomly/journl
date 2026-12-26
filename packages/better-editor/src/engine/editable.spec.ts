// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createCollaborativeDocument } from "../collaboration/collaborative-document";
import { createCollaborativeEditor } from "../collaboration/collaborative-editor";
import { connectDocument } from "../testing/connected-documents";
import { testDocument } from "../testing/contract";
import { lockEditing } from "./editable";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setUp() {
  const { connect, snapshot } = connectDocument("a");
  const open = () => {
    const document = createCollaborativeDocument({
      definition: testDocument,
      snapshot,
      transport: connect().transport,
    });
    const element = window.document.createElement("div");
    return createCollaborativeEditor({ document, element });
  };
  const [mine, theirs] = [open(), open()];
  return {
    mine,
    [Symbol.dispose]() {
      mine.destroy();
      theirs.destroy();
    },
    settle: () => vi.advanceTimersByTimeAsync(60_000),
    text: () => [mine, theirs].map(({ state }) => state.doc.textContent),
    theirs,
  };
}

test("a locked note refuses this person's changes and shows those of others", async () => {
  using f = setUp();
  f.mine.commands.insertContentAt(2, "Mine");
  await f.settle();
  const unlock = lockEditing(f.mine, "draft");

  f.mine.commands.insertContentAt(2, "No ");
  expect(f.mine.commands.undo()).toBe(false);
  f.theirs.commands.insertContentAt(6, " and theirs");
  await f.settle();
  expect(f.text()).toEqual(["Mine and theirsa", "Mine and theirsa"]);

  unlock();
  expect(f.mine.commands.undo()).toBe(true);
  await f.settle();
  expect(f.text()).toEqual([" and theirsa", " and theirsa"]);
});

test("each lock and the option count on their own, and a change is told once", () => {
  using f = setUp();
  const heard = vi.fn();
  f.mine.on("editableChange", () => heard(f.mine.isEditable));

  const unlockDraft = lockEditing(f.mine, "draft");
  const unlockUnsaved = lockEditing(f.mine, "unsaved");
  f.mine.setEditable(false);
  unlockDraft();
  f.mine.setEditable(true);
  expect(f.mine.isEditable).toBe(false);
  unlockUnsaved();
  expect(heard.mock.calls).toEqual([[false], [true]]);
});
