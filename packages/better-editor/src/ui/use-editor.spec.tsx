// @vitest-environment jsdom

import { type Editor, Extension, Node } from "@tiptap/core";
import { undo } from "@tiptap/pm/history";
import { act, startTransition, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, expectTypeOf, test, vi } from "vitest";
import { z } from "zod/v4";
import { createCollaborativeDocument } from "../engine/collaboration";
import type { EditorCommit } from "../engine/editor";
import { defineBlock } from "../spec/block";
import { compose } from "../spec/compose";
import { testDocument } from "../testing/contract";
import { handbook } from "../testing/handbook";
import { type UseEditorOptions, useEditor } from "./use-editor";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

test("standalone editors need a definition and initial content", () => {
  type Options = UseEditorOptions<typeof handbook>;
  expectTypeOf<{ definition: typeof handbook }>().not.toExtend<Options>();
  expectTypeOf<{ initialBlocks: [] }>().not.toExtend<Options>();
  expectTypeOf<"document">().not.toExtend<keyof Options>();
});

test("invalid content can be recovered but a foreign extension reaches React", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const blocks = [{ id: "p", type: "paragraph" as const }];
  function View({ invalidExtension = false }) {
    const { host, error } = useEditor({
      definition: testDocument,
      extensions: invalidExtension ? [Node.create({ name: "foreign" })] : [],
      initialBlocks: invalidExtension ? blocks : [...blocks, ...blocks],
    });
    return <div ref={host} data-error={error?.kind} />;
  }
  try {
    await act(async () => root.render(<View />));
    expect(container.querySelector('[data-error="read"]')).not.toBeNull();
    await expect(
      act(async () => root.render(<View key="new" invalidExtension />)),
    ).rejects.toThrow("Extension outside the document definition: foreign");
  } finally {
    await act(async () => root.unmount());
  }
});

test("core commits to the current callback, preserves mounted state on save, and destroys on unmount", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const first = vi.fn();
  const second = vi.fn();
  const extensions = [Extension.create({ name: "testPresentation" })];
  let mounted: Editor | undefined;
  function View({ onCommit }: { onCommit: EditorCommit<typeof testDocument> }) {
    const { editor, error, host } = useEditor({
      definition: testDocument,
      extensions,
      initialBlocks: [{ id: "paragraph", type: "paragraph" }],
      onCommit,
    });
    mounted = editor;
    expect(error).toBeUndefined();
    return <div ref={host} />;
  }
  try {
    await act(async () => root.render(<View onCommit={first} />));
    const editor = mounted;
    expect(editor).toBeDefined();
    expect(
      editor?.extensionManager.extensions.filter(
        (item) => item.name === "testPresentation",
      ),
    ).toHaveLength(1);
    await act(async () => {
      editor?.commands.insertContent("First");
    });
    expect(first).toHaveBeenCalledOnce();
    expect(first.mock.calls[0]?.[0][0]).toMatchObject({
      id: "paragraph",
      type: "paragraph",
    });
    const selection = editor?.state.selection;
    await act(async () => root.render(<View onCommit={second} />));
    expect(mounted).toBe(editor);
    expect(editor?.state.selection).toBe(selection);
    await act(async () => {
      editor?.commands.insertContent(" second");
    });
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    expect(editor?.state.doc.textContent).toBe("First second");
    await act(async () => root.unmount());
    expect(editor?.isDestroyed).toBe(true);
  } finally {
    host.remove();
  }
});

test("live editability preserves the draft until React replaces the keyed editor", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const extension = Extension.create({ name: "stable" });
  let current: ReturnType<typeof useEditor> | undefined;
  function View({ editable }: { editable: boolean }) {
    current = useEditor({
      definition: testDocument,
      editable,
      extensions: [extension],
      initialBlocks: [{ content: "Initial", id: "initial", type: "paragraph" }],
    });
    return <div ref={current.host} />;
  }
  try {
    await act(async () => root.render(<View editable />));
    const original = current?.editor;
    await act(async () => {
      original?.commands.insertContent("Changed ");
    });
    await act(async () => root.render(<View editable={false} />));
    expect(current?.editor).toBe(original);
    expect(original?.isEditable).toBe(false);
    expect(original?.state.doc.textContent).toContain("Changed");
    expect(current?.error).toBeUndefined();
    await act(async () => root.render(<View key="second" editable />));
    expect(original?.isDestroyed).toBe(true);
    expect(current?.editor).not.toBe(original);
    expect(current?.editor?.state.doc.textContent).toBe("Initial");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("undo to the last saved content clears a failed commit without saving again", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const failure = new Error("Consumer save failed");
  const save = vi.fn(() => {
    throw failure;
  });
  let current: ReturnType<typeof useEditor> | undefined;
  function View() {
    current = useEditor({
      definition: testDocument,
      editable: true,
      extensions: [],
      initialBlocks: [{ content: [], id: "p", type: "paragraph" }],
      onCommit: save,
    });
    return <div ref={current.host} />;
  }
  try {
    await act(async () => root.render(<View />));
    await act(async () => {
      current?.editor?.commands.insertContent("Still writing");
    });
    expect(current?.error).toEqual({ cause: failure, kind: "commit" });
    const editor = current?.editor;
    if (!editor) throw new Error("Missing draft");
    expect(editor.isEditable).toBe(true);
    await act(async () => {
      expect(undo(editor.state, editor.view.dispatch)).toBe(true);
    });
    expect(editor.state.doc.textContent).toBe("");
    expect(save).toHaveBeenCalledOnce();
    expect(current?.error).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("consumer mutation cannot corrupt cached snapshots or future operation IDs", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let current: ReturnType<typeof useEditor> | undefined;
  const ids: string[] = [];
  function View() {
    current = useEditor({
      definition: testDocument,
      editable: true,
      extensions: [],
      initialBlocks: [{ id: "p", type: "paragraph" }],
      onCommit: (blocks, operations) => {
        for (const operation of operations)
          if ("id" in operation) ids.push(operation.id);
        const first = blocks[0];
        if (first) first.id = "consumer mutation";
        const operation = operations[0];
        if (operation && "id" in operation) operation.id = "consumer mutation";
      },
    });
    return <div ref={current.host} />;
  }
  try {
    await act(async () => root.render(<View />));
    await act(async () => {
      current?.editor?.commands.insertContent("First");
    });
    await act(async () => {
      current?.editor?.commands.insertContent(" second");
    });
    expect(current?.error).toBeUndefined();
    expect(ids).toEqual(["p", "p"]);
    expect(current?.editor?.state.doc.textContent).toBe("First second");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("commit retry retains missed edits and clears the consumer error", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let current: ReturnType<typeof useEditor> | undefined;
  let attempts = 0;
  const received: unknown[] = [];
  function View() {
    current = useEditor({
      definition: testDocument,
      editable: true,
      extensions: [],
      initialBlocks: [{ id: "p", type: "paragraph" }],
      onCommit: (blocks, operations) => {
        attempts++;
        if (attempts === 1) throw new Error("Consumer failed");
        received.push({ blocks, operations });
      },
    });
    return <div ref={current.host} />;
  }
  try {
    await act(async () => root.render(<View />));
    await act(async () => {
      current?.editor?.commands.insertContent("Retained");
    });
    expect(current?.error?.kind).toBe("commit");
    await act(async () => {
      expect(current?.retryCommit()).toBe(true);
    });
    expect(attempts).toBe(2);
    expect(current?.error).toBeUndefined();
    expect(received).toMatchObject([
      {
        blocks: [{ content: [{ text: "Retained" }], id: "p" }],
        operations: [
          {
            data: { content: [{ text: "Retained" }] },
            id: "p",
            type: "update",
          },
        ],
      },
    ]);
    expect(current?.editor?.isEditable).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("changing definition without a new key cannot route old edits or retries to a new owner", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const save = vi.fn().mockImplementationOnce(() => {
    throw new Error("retry");
  });
  const other = vi.fn();
  const second = Object.freeze([...handbook]);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  let current: ReturnType<typeof useEditor> | undefined;
  function View({ swap = false }: { swap?: boolean }) {
    current = useEditor({
      definition: swap ? second : handbook,
      editable: !swap,
      initialBlocks: [{ id: "a", type: "paragraph" }],
      onCommit: swap ? other : save,
    });
    return <div ref={current.host} />;
  }
  try {
    await act(async () => root.render(<View />));
    await act(async () => {
      current?.editor?.commands.insertContent("A");
    });
    await act(async () => root.render(<View swap />));
    expect(current?.error?.kind).toBe("commit");
    expect(current?.editor?.isEditable).toBe(false);
    await act(async () => {
      current?.retryCommit();
      current?.editor?.commands.insertContent("B");
    });
    expect(current?.error).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("key"));
    await act(async () => root.render(<View />));
    expect(current?.error).toBeUndefined();
    expect(current?.editor?.state.doc.textContent).toBe("AB");
    expect(other).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(3);
  } finally {
    warn.mockRestore();
    await act(async () => root.unmount());
  }
});

test("a suspended key change cannot redirect the current draft's writes", async () => {
  const root = createRoot(document.createElement("div"));
  const save = vi.fn();
  const other = vi.fn();
  const waiting = new Promise<never>(() => {});
  let mounted: Editor | undefined;
  function View({ swap = false }: { swap?: boolean }) {
    const { editor, host } = useEditor({
      definition: handbook,
      initialBlocks: [{ id: swap ? "b" : "a", type: "paragraph" }],
      onCommit: swap ? other : save,
    });
    useLayoutEffect(() => {
      mounted = editor;
    }, [editor]);
    if (swap) throw waiting;
    return <div ref={host} />;
  }
  try {
    await act(async () => root.render(<View key="a" />));
    await act(async () =>
      startTransition(() => root.render(<View key="b" swap />)),
    );
    await act(async () => {
      mounted?.commands.insertContent("edit");
    });
    expect(other).not.toHaveBeenCalled();
    expect(save.mock.calls[0]?.[0]).toMatchObject([
      { content: [{ text: "edit" }], id: "a" },
    ]);
  } finally {
    await act(async () => root.unmount());
  }
});

test("a nested collaboration extension cannot take ownership of a draft", async () => {
  const shared = createCollaborativeDocument({
    blocks: [{ content: "Shared", id: "a", type: "paragraph" }],
    definition: handbook,
  });
  const root = createRoot(document.createElement("div"));
  const bundle = Extension.create({
    addExtensions: () => [shared.extension],
    name: "bundle",
  });
  function View() {
    const { host } = useEditor({
      definition: handbook,
      extensions: [bundle],
      initialBlocks: [{ content: "Draft", id: "b", type: "paragraph" }],
    });
    return <div ref={host} />;
  }
  try {
    await expect(act(async () => root.render(<View />))).rejects.toThrow(
      "Collaboration requires a session document",
    );
  } finally {
    await act(async () => root.unmount());
    shared.destroy();
  }
});

test("an asynchronous custom validator reaches React as a programming error", async () => {
  const root = createRoot(document.createElement("div"));
  const definition = compose(
    ...handbook,
    defineBlock("task", {
      content: "inline",
      props: z.strictObject({}).transform(async () => ({})),
    }),
  );
  function View() {
    const { host } = useEditor({
      definition,
      initialBlocks: [{ id: "t", props: {}, type: "task" }],
    });
    return <div ref={host} />;
  }
  try {
    await expect(act(async () => root.render(<View />))).rejects.toThrow(
      "Editor validation must be synchronous",
    );
  } finally {
    await act(async () => root.unmount());
  }
});

test("an invalid edit stops further saves and leaves the text available to copy", async () => {
  const root = createRoot(document.createElement("div"));
  const save = vi.fn();
  let current: ReturnType<typeof useEditor> | undefined;
  function View() {
    current = useEditor({
      definition: handbook,
      initialBlocks: [
        {
          content: "Keep me",
          id: "a",
          props: { tone: "note" },
          type: "callout",
        },
      ],
      onCommit: save,
    });
    return <div ref={current.host} />;
  }
  try {
    await act(async () => root.render(<View />));
    const editor = current?.editor;
    if (!editor) throw new Error("Expected an editor");
    await act(async () => {
      editor.view.dispatch(
        editor.state.tr.setNodeAttribute(1, "props", { tone: "invalid" }),
      );
    });
    expect(current?.error?.kind).toBe("read");
    expect(editor.isEditable).toBe(false);
    expect(editor.state.doc.textContent).toBe("Keep me");
    await act(async () => {
      editor.view.dispatch(
        editor.state.tr.setNodeAttribute(1, "props", { tone: "warning" }),
      );
    });
    expect(save).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
  }
});
