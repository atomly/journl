// @vitest-environment jsdom

import { isMacOS } from "@tiptap/core";
import { undo } from "@tiptap/pm/history";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { expect, test, vi } from "vitest";
import { decodeBlocks } from "../serialization/tiptap";
import { testDocument } from "../testing/contract";
import { blockDrag, dropBlockDrag, moveBlockDrag } from "./block-drag";
import { createEditor } from "./editor";
import { blockAt } from "./identity";
import { BLOCK_DRAG_MIME, beginNativeBlockDrag } from "./native-block-drag";
import { BlockRangeSelection } from "./selection";

function fixture() {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createEditor({
    definition: testDocument,
    element,
    extensions: [],
    initialBlocks: [
      {
        children: [{ content: "Nested", id: "child", type: "paragraph" }],
        content: "console.log('once')",
        id: "code",
        type: "codeBlock",
      },
      { content: "Target", id: "target", type: "paragraph" },
      { content: "Last", id: "last", type: "paragraph" },
    ],
  });
  editor.view.dom.classList.add("better-editor-tiptap");
  const values = new Map<string, string>();
  const transfer = {
    getData: (type: string) => values.get(type) ?? "",
    setData: (type: string, value: string) => values.set(type, value),
  } as unknown as DataTransfer;
  const select = (id: string) =>
    editor.view.dispatch(
      editor.state.tr.setSelection(
        NodeSelection.create(
          editor.state.doc,
          blockAt(editor.state.doc, id).pos,
        ),
      ),
    );
  select("code");
  beginNativeBlockDrag(editor, transfer);
  // jsdom has no layout. Each row is 30 pixels high, in the order of the page.
  const rows = () => [
    ...editor.view.dom.querySelectorAll("[data-better-editor-body]"),
  ];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const row = rows().indexOf(this);
      return row < 0
        ? new DOMRect(0, 0, 200, rows().length * 30)
        : new DOMRect(0, row * 30, 200, 30);
    },
  );
  document.elementsFromPoint = (_, y) => {
    const row = rows()[Math.floor(y / 30)];
    return row ? [row] : [];
  };
  /** Drag to a block, and let go there. */
  const drop = (id: string, copy = false, half = 0.75) => {
    const row = rows().findIndex(
      (body) =>
        body.closest<HTMLElement>("[data-block-id]")?.dataset.blockId === id,
    );
    const fire = (type: string) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: 10,
        clientY: (row + half) * 30,
        ...(isMacOS() ? { altKey: copy } : { ctrlKey: copy }),
      });
      Object.defineProperty(event, "dataTransfer", { value: transfer });
      editor.view.dom.dispatchEvent(event);
      return event;
    };
    fire("dragover");
    return fire("drop");
  };
  return {
    blocks: () => decodeBlocks(editor.state.doc),
    cleanup: () => {
      editor.destroy();
      element.remove();
      vi.restoreAllMocks();
    },
    drop,
    editor,
    select,
    transfer,
  };
}

test("native code moves once with its children after the live selection is lost; undo is atomic", () => {
  const f = fixture();
  try {
    f.select("last");
    expect(f.drop("last").defaultPrevented).toBe(true);
    expect(f.blocks().map((b) => b.id)).toEqual(["target", "last", "code"]);
    expect(f.blocks()[2]?.children?.map((b) => b.id)).toEqual(["child"]);
    expect(undo(f.editor.state, f.editor.view.dispatch)).toBe(true);
    expect(f.blocks().map((b) => b.id)).toEqual(["code", "target", "last"]);
  } finally {
    f.cleanup();
  }
});

test("source bookmarks follow preceding document edits without deleting another block", () => {
  const f = fixture();
  try {
    const schema = f.editor.schema;
    const wrapper = schema.nodes.betterEditorBlock;
    const paragraph = schema.nodes.paragraph;
    if (!wrapper || !paragraph) throw new Error("Missing schema");
    f.editor.view.dispatch(
      f.editor.state.tr.insert(
        0,
        wrapper.create(
          { id: "before" },
          paragraph.create(null, schema.text("Before")),
        ),
      ),
    );
    const target = blockAt(f.editor.state.doc, "target");
    f.editor.view.dispatch(
      f.editor.state.tr.insertText("changed ", target.pos + 2),
    );
    f.select("target");
    f.drop("last");
    expect(f.blocks().map((b) => b.id)).toEqual([
      "before",
      "target",
      "last",
      "code",
    ]);
    expect(f.editor.state.doc.textContent).toContain("changed Target");
    expect(undo(f.editor.state, f.editor.view.dispatch)).toBe(true);
    expect(f.editor.state.doc.textContent).toContain("changed Target");
  } finally {
    f.cleanup();
  }
});

test("explicit native copies alone create fresh parent and descendant identities", () => {
  const f = fixture();
  try {
    f.drop("last", true);
    const blocks = f.blocks();
    expect(blocks).toHaveLength(4);
    expect(blocks[0]?.id).toBe("code");
    expect(blocks[3]?.id).not.toBe("code");
    expect(blocks[3]?.children?.[0]?.id).not.toBe("child");
    expect(blocks[3]?.content).toEqual(blocks[0]?.content);
  } finally {
    f.cleanup();
  }
});

for (const reason of [
  "self",
  "removed",
  "ended",
  "stale-token",
  "read-only",
] as const) {
  test(`owned ${reason} drop cannot fall through into clipboard duplication`, () => {
    const f = fixture();
    try {
      if (reason === "read-only") f.editor.setEditable(false);
      else if (reason === "removed") {
        const code = blockAt(f.editor.state.doc, "code");
        f.editor.view.dispatch(
          f.editor.state.tr.delete(code.pos, code.pos + code.node.nodeSize),
        );
      } else if (reason === "ended")
        document.dispatchEvent(new Event("dragend"));
      else if (reason === "stale-token") {
        const payload = JSON.parse(f.transfer.getData(BLOCK_DRAG_MIME));
        f.transfer.setData(
          BLOCK_DRAG_MIME,
          JSON.stringify({ ...payload, drag: "stale" }),
        );
      }
      const before = f.editor.state.doc.toJSON();
      f.drop(reason === "self" ? "code" : "last");
      expect(f.editor.state.doc.toJSON()).toEqual(before);
    } finally {
      f.cleanup();
    }
  });
}

test("selection-only changes during a gesture do not change the captured source", () => {
  const f = fixture();
  try {
    f.editor.view.dispatch(
      f.editor.state.tr.setSelection(
        TextSelection.create(
          f.editor.state.doc,
          blockAt(f.editor.state.doc, "target").pos + 3,
        ),
      ),
    );
    f.drop("last");
    expect(f.blocks().map((b) => b.id)).toEqual(["target", "last", "code"]);
  } finally {
    f.cleanup();
  }
});

test("selected sibling ranges move together and keep their descendants", () => {
  const f = fixture();
  try {
    const last = blockAt(f.editor.state.doc, "last");
    f.editor.view.dispatch(
      f.editor.state.tr.setSelection(
        BlockRangeSelection.create(f.editor.state.doc, 0, last.pos),
      ),
    );
    beginNativeBlockDrag(f.editor, f.transfer);
    f.select("last");
    f.drop("last");
    expect(f.blocks().map((b) => b.id)).toEqual(["last", "code", "target"]);
    expect(f.blocks()[1]?.children?.map((b) => b.id)).toEqual(["child"]);
  } finally {
    f.cleanup();
  }
});

test("a block dropped on the upper half of a row lands above it", () => {
  const f = fixture();
  try {
    f.drop("last");
    f.select("code");
    beginNativeBlockDrag(f.editor, f.transfer);
    f.drop("target", false, 0.25);
    expect(f.blocks().map((b) => b.id)).toEqual(["code", "target", "last"]);
  } finally {
    f.cleanup();
  }
});

for (const unavailable of ["read-only", "missing-controller"] as const) {
  test(`native start is rejected when ${unavailable}`, () => {
    const f = fixture();
    try {
      if (unavailable === "read-only") f.editor.setEditable(false);
      else f.editor.unregisterPlugin("better-editor-native-block-drag");
      f.transfer.setData(BLOCK_DRAG_MIME, "");
      expect(beginNativeBlockDrag(f.editor, f.transfer)).toBe(false);
      expect(f.transfer.getData(BLOCK_DRAG_MIME)).toBe("");
    } finally {
      f.cleanup();
    }
  });
}

test("the drop uses the line, and a block that lost its line stays", () => {
  const f = fixture();
  try {
    moveBlockDrag(f.editor, { x: 10, y: 100 });
    expect(blockDrag(f.editor)?.landing).toEqual({ after: false, id: "last" });
    expect(document.querySelectorAll('[class*="drop-indicator"]').length).toBe(
      1,
    );
    const last = blockAt(f.editor.state.doc, "last");
    f.editor.view.dispatch(
      f.editor.state.tr.delete(last.pos, last.pos + last.node.nodeSize),
    );
    expect(document.querySelectorAll('[class*="drop-indicator"]').length).toBe(
      0,
    );
    dropBlockDrag(f.editor);
    expect(f.blocks().map((b) => b.id)).toEqual(["code", "target"]);
  } finally {
    f.cleanup();
  }
});
