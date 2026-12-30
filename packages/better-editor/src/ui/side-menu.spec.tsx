// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { blockDrag } from "../engine/block-drag";
import { selectedBlock } from "../engine/commands";
import { blockAt } from "../engine/identity";
import {
  testDocumentExtensions,
  testDocumentNode as toTiptapDocument,
} from "../testing/extensions";
import { TiptapSideMenu } from "./side-menu";

// The test page draws nothing, so its letters have no place.
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

/** The cursor only counts in the note that has the focus. */
const focusNote = (editor: Editor) =>
  editor.view.dom.dispatchEvent(new FocusEvent("focus"));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
// jsdom has no pointer capture.
Element.prototype.setPointerCapture = () => {};

test.each(["pointerup", "pointercancel"] as const)(
  "another pointer's %s does not finish a block-handle press",
  async (ending) => {
    vi.stubGlobal("matchMedia", () => ({
      addEventListener() {},
      matches: false,
      removeEventListener() {},
    }));
    const surface = document.createElement("div");
    const host = document.createElement("div");
    document.body.append(surface, host);
    const editor = new Editor({
      content: toTiptapDocument([
        { content: "Alpha", id: "alpha", type: "paragraph" },
      ]).toJSON(),
      element: surface,
      extensions: testDocumentExtensions(),
    });
    focusNote(editor);
    const root = createRoot(host);
    const pointer = (target: EventTarget, type: string, pointerId: number) => {
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          isPrimary: true,
          pointerId,
          pointerType: "mouse",
        }),
      );
    };
    try {
      await act(async () =>
        root.render(
          <TiptapSideMenu
            editor={editor}
            renderMenu={() => <span>Block menu contents</span>}
            visible
          />,
        ),
      );
      await act(async () => editor.commands.setTextSelection(3));
      const handle = document.querySelector('[aria-label="Block actions"]');
      if (!handle) throw new Error("Missing block handle");

      await act(async () => pointer(handle, "pointerdown", 1));
      await act(async () => pointer(document.body, ending, 2));
      expect(document.body.textContent).not.toContain("Block menu contents");
      await act(async () => pointer(handle, "pointerup", 1));
      expect(document.body.textContent).toContain("Block menu contents");
    } finally {
      await act(async () => root.unmount());
      editor.destroy();
      surface.remove();
      host.remove();
      vi.unstubAllGlobals();
    }
  },
);

const pointer = (target: EventTarget, type: string, clientX = 0) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      clientX,
      isPrimary: true,
      pointerId: 1,
      pointerType: "touch",
    }),
  );

/** What someone can be doing with the handle of a block when it goes away. */
const interactions = {
  "a drag of it": async (handle: Element) => {
    await act(async () => pointer(handle, "pointerdown"));
    await act(async () => pointer(handle, "pointermove", 30));
  },
  "a finger on its handle": (handle: Element) =>
    act(async () => pointer(handle, "pointerdown")),
  "its menu open": async (handle: Element) => {
    await act(async () => pointer(handle, "pointerdown"));
    await act(async () => pointer(handle, "pointerup"));
  },
};

test.each(Object.entries(interactions))(
  "deleting a block with %s keeps the handles of the other blocks",
  async (_name, interact) => {
    vi.stubGlobal("matchMedia", () => ({
      addEventListener() {},
      matches: true,
      removeEventListener() {},
    }));
    const surface = document.createElement("div");
    const host = document.createElement("div");
    document.body.append(surface, host);
    const editor = new Editor({
      content: toTiptapDocument([
        { content: "Alpha", id: "alpha", type: "paragraph" },
        { content: "Beta", id: "beta", type: "paragraph" },
        { content: "Gamma", id: "gamma", type: "paragraph" },
      ]).toJSON(),
      element: surface,
      extensions: testDocumentExtensions(),
    });
    focusNote(editor);
    const root = createRoot(host);
    const findHandle = () =>
      document.querySelector('[aria-label="Block actions"]');
    try {
      await act(async () =>
        root.render(
          <TiptapSideMenu
            editor={editor}
            renderMenu={() => <span>Block menu contents</span>}
            visible
          />,
        ),
      );
      await act(async () => editor.commands.setTextSelection(3));
      const handle = findHandle();
      if (!handle) throw new Error("Missing block handle");
      await interact(handle);
      // The software keyboard, another tab or another person deletes it.
      await act(async () => {
        const size = editor.state.doc.firstChild?.nodeSize ?? 0;
        editor.view.dispatch(editor.state.tr.delete(0, size));
      });
      expect(editor.state.doc.textContent).toBe("BetaGamma");
      expect(document.body.textContent).not.toContain("Block menu contents");
      // It goes to the caret's block, also when the caret does not move again.
      expect(findHandle()).not.toBeNull();
      await act(async () => editor.commands.setTextSelection(12));
      expect(findHandle()).not.toBeNull();
    } finally {
      await act(async () => root.unmount());
      editor.destroy();
      surface.remove();
      host.remove();
      vi.unstubAllGlobals();
    }
  },
);

/** A menu for the blocks Alpha and Beta on a touch screen. */
async function touchMenu() {
  vi.stubGlobal("matchMedia", () => ({
    addEventListener() {},
    matches: true,
    removeEventListener() {},
  }));
  const surface = document.createElement("div");
  const host = document.createElement("div");
  document.body.append(surface, host);
  const editor = new Editor({
    content: toTiptapDocument([
      { content: "Alpha", id: "alpha", type: "paragraph" },
      { content: "Beta", id: "beta", type: "paragraph" },
    ]).toJSON(),
    editorProps: { attributes: { class: "better-editor-tiptap" } },
    element: surface,
    extensions: testDocumentExtensions(),
  });
  focusNote(editor);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <TiptapSideMenu
        editor={editor}
        renderMenu={() => <span>Block menu contents</span>}
        visible
      />,
    ),
  );
  return {
    /** Put the caret in a block, as the browser reports it. */
    caret: (block: "alpha" | "beta") =>
      act(async () =>
        editor.commands.setTextSelection(block === "alpha" ? 3 : 12),
      ),
    async destroy() {
      await act(async () => root.unmount());
      editor.destroy();
      surface.remove();
      host.remove();
      vi.unstubAllGlobals();
    },
    /** Wait until the handle is drawn beside its block. */
    drawn: () =>
      act(async () => {
        for (let frame = 0; frame < 3; frame++)
          await new Promise(requestAnimationFrame);
      }),
    editor,
    focus: () =>
      act(async () => {
        focusNote(editor);
      }),
    /** Press the handle, and tell which block that selects. */
    async press() {
      const handle = document.querySelector('[aria-label="Block actions"]');
      if (!handle) throw new Error("Missing block handle");
      await act(async () => pointer(handle, "pointerdown"));
      await act(async () => pointer(handle, "pointerup"));
      return selectedBlock(editor.state)?.id;
    },
    /** Does not wait, so the handle is not drawn again yet. */
    remove: (block: "alpha" | "beta") =>
      act(() => {
        const { node, pos } = blockAt(editor.state.doc, block);
        editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize));
      }),
    tap: (block: "alpha" | "beta") =>
      act(async () => {
        const row = surface.querySelector(
          `[data-block-id="${block}"] [data-better-editor-body]`,
        );
        if (!row) throw new Error("Missing block");
        pointer(row, "pointerup");
      }),
  };
}

test("the handle stays on a tapped block when the editor gets focus", async () => {
  const menu = await touchMenu();
  try {
    await menu.caret("alpha");
    await menu.tap("beta");
    // The browser reports the focus before it moves the caret.
    await menu.focus();
    await menu.drawn();
    expect(await menu.press()).toBe("beta");
  } finally {
    await menu.destroy();
  }
});

test("the handle follows the caret right after a tap", async () => {
  const menu = await touchMenu();
  try {
    await menu.caret("beta");
    // The caret is there already, so this tap does not move it.
    await menu.tap("beta");
    await menu.caret("alpha");
    await menu.drawn();
    expect(await menu.press()).toBe("alpha");
  } finally {
    await menu.destroy();
  }
});

test("a press takes the block that the handle is drawn beside", async () => {
  const menu = await touchMenu();
  try {
    await menu.caret("alpha");
    await menu.drawn();
    // The handle needs a frame to move beside the other block.
    await menu.caret("beta");
    expect(await menu.press()).toBe("alpha");
  } finally {
    await menu.destroy();
  }
});

test("a press still works when the block beside the handle was just deleted", async () => {
  const menu = await touchMenu();
  try {
    await menu.caret("alpha");
    await menu.drawn();
    menu.remove("alpha");
    expect(await menu.press()).toBe("beta");
    expect(document.body.textContent).toContain("Block menu contents");
  } finally {
    await menu.destroy();
  }
});

test("a handle that comes back stays hidden until it has its new position", async () => {
  vi.stubGlobal("matchMedia", () => ({
    addEventListener() {},
    matches: false,
    removeEventListener() {},
  }));
  const surface = document.createElement("div");
  const host = document.createElement("div");
  document.body.append(surface, host);
  const editor = new Editor({
    content: toTiptapDocument([
      { content: "Alpha", id: "alpha", type: "paragraph" },
    ]).toJSON(),
    editorProps: { attributes: { class: "better-editor-tiptap" } },
    element: surface,
    extensions: testDocumentExtensions(),
  });
  // jsdom has no layout, and a block outside the screen hides its handle.
  const layout = [
    vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(200, 200, 100, 20)),
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1000),
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(1000),
  ];
  focusNote(editor);
  const root = createRoot(host);
  const render = (visible: boolean) =>
    act(async () =>
      root.render(
        <TiptapSideMenu
          editor={editor}
          renderMenu={() => null}
          visible={visible}
        />,
      ),
    );
  const visibility = () =>
    document.querySelector<HTMLElement>("[data-tiptap-side-menu]")?.style
      .visibility;
  const frames = () =>
    act(async () => {
      for (let frame = 0; frame < 3; frame++)
        await new Promise(requestAnimationFrame);
    });
  try {
    await render(true);
    await act(async () => editor.commands.setTextSelection(3));
    await frames();
    expect(visibility()).toBe("");
    await render(false);
    expect(visibility()).toBeUndefined();
    await render(true);
    expect(visibility()).toBe("hidden");
    await frames();
    expect(visibility()).toBe("");
  } finally {
    await act(async () => root.unmount());
    for (const mock of layout) mock.mockRestore();
    editor.destroy();
    surface.remove();
    host.remove();
    vi.unstubAllGlobals();
  }
});

test.each(["pointerup", "pointercancel"])(
  "a drag that ends with its first move is over (%s)",
  async (ending) => {
    const menu = await touchMenu();
    try {
      await menu.caret("alpha");
      const handle = document.querySelector('[aria-label="Block actions"]');
      if (!handle) throw new Error("Missing block handle");
      for (let attempt = 0; attempt < 2; attempt++) {
        await act(async () => pointer(handle, "pointerdown"));
        await act(async () => {
          pointer(handle, "pointermove", 30);
          // Only a mouse gets a copy of the block.
          expect(document.body.textContent?.match(/Alpha/g)).toHaveLength(1);
          pointer(handle, ending, 30);
        });
        expect(blockDrag(menu.editor)).toBeUndefined();
        expect(handle.getAttribute("aria-pressed")).toBeNull();
        expect(document.body.textContent).not.toContain("Block menu contents");
      }
      // The next tap is a tap again.
      await menu.press();
      expect(document.body.textContent).toContain("Block menu contents");
    } finally {
      await menu.destroy();
    }
  },
);

test("a letter during a drag doesn't replace the dragged block", async () => {
  const menu = await touchMenu();
  try {
    await menu.caret("alpha");
    const handle = document.querySelector('[aria-label="Block actions"]');
    if (!handle) throw new Error("Missing block handle");
    const type = () => {
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "x",
      });
      menu.editor.view.dom.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await act(async () => pointer(handle, "pointerdown"));
    await act(async () => pointer(handle, "pointermove", 30));
    expect(type()).toBe(true);
    await act(async () => pointer(handle, "pointerup", 30));
    expect(type()).toBe(false);
  } finally {
    await menu.destroy();
  }
});
