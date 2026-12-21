// @vitest-environment jsdom
import type { Editor } from "@tiptap/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, expectTypeOf, test } from "vitest";
import { createCollaborativeDocument } from "../engine/collaboration";
import { handbook } from "../testing/handbook";
import {
  type UseCollaborativeEditorOptions,
  useCollaborativeEditor,
} from "./use-collaborative-editor";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

test("only the session supplies collaborative content and commits", () => {
  type Options = UseCollaborativeEditorOptions<typeof handbook>;
  expectTypeOf<
    Extract<keyof Options, "initialBlocks" | "definition" | "onCommit">
  >().toBeNever();
  expectTypeOf<ReturnType<typeof useCollaborativeEditor>>().not.toHaveProperty(
    "retryCommit",
  );
});

test("switching documents only replaces the view and never sends edits to the old document", async () => {
  const first = createCollaborativeDocument({
    blocks: [{ content: "draft", id: "p", type: "paragraph" }],
    definition: handbook,
  });
  const second = createCollaborativeDocument({
    blocks: [{ content: "other", id: "q", type: "paragraph" }],
    definition: handbook,
  });
  const root = createRoot(document.createElement("div"));
  let mounted: Editor | undefined;
  function View({ doc, editable }: { doc: typeof first; editable: boolean }) {
    const { editor, host } = useCollaborativeEditor({
      document: doc,
      editable,
    });
    mounted = editor;
    return <div ref={host} />;
  }
  try {
    await act(async () => root.render(<View doc={first} editable={false} />));
    const original = mounted;
    expect(original?.isEditable).toBe(false);
    await act(async () => root.render(<View doc={first} editable />));
    expect(mounted).toBe(original);
    await act(async () => {
      mounted?.chain().setTextSelection(2).insertContent("A").run();
    });
    await act(async () => root.render(<View doc={second} editable />));
    expect(original?.isDestroyed).toBe(true);
    expect(mounted?.state.doc.textContent).toBe("other");
    await act(async () => {
      mounted?.chain().setTextSelection(2).insertContent("B").run();
    });
    await act(async () => root.unmount());
    expect(first.blocks()).toMatchObject([
      { content: [{ text: "Adraft" }], id: "p" },
    ]);
    expect(second.blocks()).toMatchObject([
      { content: [{ text: "Bother" }], id: "q" },
    ]);
  } finally {
    first.destroy();
    second.destroy();
  }
});
