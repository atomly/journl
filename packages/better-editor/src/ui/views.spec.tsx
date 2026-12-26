// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { act, createContext, useContext } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { compose } from "../spec/compose";
import { callout, handbook, mention } from "../testing/handbook";
import { EditorContent } from "./editor-content";
import { useEditor } from "./use-editor";
import { NodeViews, useNodeViews } from "./views";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const group = compose(callout, mention);
const Theme = createContext("default");
function Label({ tone }: { tone: string }) {
  return (
    <span>
      {useContext(Theme)} {tone}
    </span>
  );
}
test("portals keep host context and a stable editable content DOM", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  let mounted: Editor | undefined;
  function View() {
    const views = useNodeViews(group);
    const { editor } = useEditor({
      definition: handbook,
      extensions: [views.extension],
      initialBlocks: [
        { content: "Hello", id: "a", props: { tone: "note" }, type: "callout" },
      ],
    });
    mounted = editor;
    return (
      <>
        <EditorContent editor={editor} />
        <NodeViews store={views}>
          {(node) =>
            node.type === "callout" ? (
              <Label tone={node.props.tone} />
            ) : (
              node.props.label
            )
          }
        </NodeViews>
      </>
    );
  }
  try {
    await act(async () =>
      root.render(
        <Theme.Provider value="host">
          <View />
        </Theme.Provider>,
      ),
    );
    const body = container.querySelector('[data-better-editor-body="callout"]');
    const content = body?.lastElementChild;
    expect(body?.textContent).toBe("host noteHello");
    await act(async () => {
      mounted?.commands.insertContentAt(2, "!");
    });
    expect(body?.lastElementChild).toBe(content);
    expect(content?.textContent).toBe("!Hello");
  } finally {
    await act(async () => root.unmount());
  }
});

test("a node with invalid properties renders the fallback instead of failing the editor", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  let mounted: Editor | undefined;
  function View() {
    const views = useNodeViews(group);
    const { editor } = useEditor({
      definition: handbook,
      extensions: [views.extension],
      initialBlocks: [
        { content: "Hello", id: "a", props: { tone: "note" }, type: "callout" },
      ],
    });
    mounted = editor;
    return (
      <>
        <EditorContent editor={editor} />
        <NodeViews
          store={views}
          fallback={(node) => <em>Unreadable {node.node.type.name}</em>}
        >
          {(node) => (node.type === "callout" ? node.props.tone : null)}
        </NodeViews>
      </>
    );
  }
  try {
    await act(async () => root.render(<View />));
    // An unvalidated local edit can leave properties the schema rejects.
    await act(async () => {
      mounted?.view.dispatch(
        mounted.state.tr.setNodeAttribute(1, "props", { tone: "invalid" }),
      );
    });
    expect(
      container.querySelector('[data-better-editor-body="callout"]')
        ?.textContent,
    ).toContain("Unreadable callout");
  } finally {
    await act(async () => root.unmount());
  }
});
