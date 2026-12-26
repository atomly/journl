// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { afterEach, expect, test, vi } from "vitest";
import { testDocument } from "../testing/contract";
import { createEditor } from "./editor";
import { blockAt } from "./identity";
import { holdMeantBlock, meantBlock } from "./meant-block";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
});

function setup() {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createEditor({
    attributes: { class: "better-editor-tiptap" },
    definition: testDocument,
    element,
    initialBlocks: ["a", "b", "c"].map((id) => ({
      content: id,
      id,
      type: "paragraph" as const,
    })),
  });
  editors.push(editor);
  return {
    editor,
    point: (id: string, options: PointerEventInit = {}) =>
      element
        .querySelector(`[data-block-id="${id}"] [data-better-editor-body]`)
        ?.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            pointerType: "mouse",
            ...options,
          }),
        ),
    remove: (id: string) => {
      const { node, pos } = blockAt(editor.state.doc, id);
      editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize));
    },
  };
}

test("another meant block is one step, which changes nothing in the note", () => {
  const f = setup();
  const step = vi.fn();
  const saved = vi.fn();
  f.editor.on("transaction", step);
  f.editor.on("update", saved);
  f.point("b");
  f.point("b");
  expect(meantBlock(f.editor)).toBe("b");
  expect(step).toHaveBeenCalledOnce();
  f.point("c", { buttons: 1 });
  expect(meantBlock(f.editor)).toBe("b");
  expect(step).toHaveBeenCalledOnce();
  expect(saved).not.toHaveBeenCalled();
  expect(f.editor.can().undo()).toBe(false);
});

test("a held block gives way only when it is deleted", () => {
  const f = setup();
  f.point("b");
  const release = holdMeantBlock(f.editor);
  f.point("c");
  f.editor.commands.setTextSelection(2);
  expect(meantBlock(f.editor)).toBe("b");
  f.remove("b");
  expect(meantBlock(f.editor)).toBe("a");
  release();
  f.point("c");
  expect(meantBlock(f.editor)).toBe("c");
});

test("a locked note means no block", () => {
  const f = setup();
  f.point("b");
  f.editor.setEditable(false);
  expect(meantBlock(f.editor)).toBeUndefined();
  f.point("c");
  expect(meantBlock(f.editor)).toBeUndefined();
  f.editor.setEditable(true);
  f.point("c");
  expect(meantBlock(f.editor)).toBe("c");
});

test("only one editor on the page means a block", () => {
  const [one, two] = [setup(), setup()];
  one.point("a");
  two.point("b");
  expect([meantBlock(one.editor), meantBlock(two.editor)]).toEqual([
    undefined,
    "b",
  ]);
});
