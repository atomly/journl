// @vitest-environment jsdom

import { expect, test, vi } from "vitest";
import { createDocumentEditor } from "../engine/editor";
import { blockAt } from "../engine/identity";
import { required } from "../engine/required";
import { handbook } from "../testing/handbook";
import { nodeViewStore } from "./node-view-store";

test("updating one callout only notifies that callout and preserves membership", () => {
  const store = nodeViewStore(["callout"]);
  const initialBlocks = ["a", "b"].map((id) => ({
    id,
    props: { tone: "note" as const },
    type: "callout" as const,
  }));
  const editor = createDocumentEditor({
    definition: handbook,
    element: document.createElement("div"),
    extensions: [store.extension],
    initialBlocks,
  });
  const keys = store.getSnapshot();
  expect(keys).toHaveLength(2);
  const membership = vi.fn();
  const a = vi.fn();
  const b = vi.fn();
  const off = [
    store.subscribe(membership),
    store.subscribeView(required(keys[0]), a),
    store.subscribeView(required(keys[1]), b),
  ];
  try {
    const pos = blockAt(editor.state.doc, "a").pos + 1;
    const node = required(editor.state.doc.nodeAt(pos));
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        props: { ...node.attrs.props, tone: "warning" },
      }),
    );
    expect(store.getSnapshot()).toBe(keys);
    expect(membership).not.toHaveBeenCalled();
    expect(a).toHaveBeenCalledOnce();
    expect(b).not.toHaveBeenCalled();
    expect(store.getView(required(keys[0]))?.node.attrs.props.tone).toBe(
      "warning",
    );
    editor.view.dispatch(editor.state.tr.setMeta("unrelated", true));
    expect(a).toHaveBeenCalledOnce();
  } finally {
    for (const unsubscribe of off) unsubscribe();
    editor.destroy();
  }
  expect(store.getSnapshot()).toEqual([]);
});
