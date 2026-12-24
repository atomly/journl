// @vitest-environment jsdom
import type { Editor } from "@tiptap/core";
import { EditorView } from "@tiptap/pm/view";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, expectTypeOf, test, vi } from "vitest";
import { createCollaborativeDocument } from "../collaboration/collaborative-document";
import { createDocumentSnapshot } from "../collaboration/document-snapshot";
import { handbook } from "../testing/handbook";
import { EditorContent } from "./editor-content";
import {
  type UseCollaborativeEditorOptions,
  useCollaborativeEditor,
} from "./use-collaborative-editor";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const never = () => new Promise<never>(() => {});
type Blocks = Parameters<
  typeof createDocumentSnapshot<typeof handbook>
>[0]["blocks"];
/** A document that nobody saves. */
const open = (documentId: string, blocks: Blocks) =>
  createCollaborativeDocument({
    definition: handbook,
    snapshot: createDocumentSnapshot({
      blocks,
      definition: handbook,
      documentId,
    }),
    transport: { commit: never, read: never },
  });

test("only the document supplies collaborative content and commits", () => {
  type Options = UseCollaborativeEditorOptions<typeof handbook>;
  expectTypeOf<
    Extract<keyof Options, "initialBlocks" | "definition" | "onCommit">
  >().toBeNever();
  expectTypeOf<ReturnType<typeof useCollaborativeEditor>>().not.toHaveProperty(
    "retryCommit",
  );
});

test("switching documents only replaces the view and never sends edits to the old document", async () => {
  const first = open("first", [
    { content: "draft", id: "p", type: "paragraph" },
  ]);
  const second = open("second", [
    { content: "other", id: "q", type: "paragraph" },
  ]);
  const root = createRoot(document.createElement("div"));
  let mounted: Editor | undefined;
  function View({ doc, editable }: { doc: typeof first; editable: boolean }) {
    const { editor } = useCollaborativeEditor({
      document: doc,
      editable,
    });
    mounted = editor;
    return <EditorContent editor={editor} />;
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
    vi.restoreAllMocks();
  }
});

test("a focused view hands its caret to the view of the next document", async () => {
  const first = open("first", [
    { content: "typed here", id: "shared", type: "paragraph" },
  ]);
  const same = open("same", [
    { content: "before", id: "other", type: "paragraph" },
    { content: "typed here", id: "shared", type: "paragraph" },
  ]);
  const elsewhere = open("elsewhere", [
    { content: "no such block", id: "new", type: "paragraph" },
  ]);
  const root = createRoot(document.createElement("div"));
  let mounted: Editor | undefined;
  function View({ doc }: { doc: typeof first }) {
    const { editor } = useCollaborativeEditor({ document: doc });
    mounted = editor;
    return <EditorContent editor={editor} />;
  }
  // jsdom cannot focus a contenteditable element. Report focus by hand.
  const focusView = (focused: boolean) => {
    if (mounted) vi.spyOn(mounted.view, "hasFocus").mockReturnValue(focused);
  };
  const caret = () => {
    const { $from } = mounted?.state.selection ?? {};
    return { offset: $from?.parentOffset, text: $from?.parent.textContent };
  };
  const focused = vi.spyOn(EditorView.prototype, "focus");
  // Keys typed before the next frame must reach the new view, so focus may not
  // wait for one.
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 0);
  const focusedNow = () => focused.mock.contexts.includes(mounted?.view);
  try {
    await act(async () => root.render(<View doc={first} />));
    mounted?.commands.setTextSelection(2 + "typed".length);
    focusView(true);

    // The same block exists, so the caret stays where it was.
    await act(async () => root.render(<View doc={same} />));
    expect(caret()).toEqual({ offset: 5, text: "typed here" });
    expect(focusedNow()).toBe(true);

    // The block is missing, so the caret goes to the end.
    focusView(true);
    await act(async () => root.render(<View doc={elsewhere} />));
    expect(caret()).toEqual({ offset: 13, text: "no such block" });
    expect(focusedNow()).toBe(true);

    // A view without focus hands nothing over.
    focusView(false);
    await act(async () => root.render(<View doc={first} />));
    expect(caret()).toEqual({ offset: 0, text: "typed here" });
    expect(focusedNow()).toBe(false);
  } finally {
    vi.restoreAllMocks();
    await act(async () => root.unmount());
  }
});
