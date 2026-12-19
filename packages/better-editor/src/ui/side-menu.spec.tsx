import { testDocumentNode as toTiptapDocument } from "../testing/extensions";
// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import {
  beginNativeBlockDrag,
  nativeBlockDragExtension,
} from "../engine/native-block-drag";

import { testDocumentExtensions } from "../testing/extensions";
import { TiptapSideMenu } from "./side-menu";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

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

const pointer = (target: EventTarget, type: string) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      isPrimary: true,
      pointerId: 1,
      pointerType: "touch",
    }),
  );

/** What someone can be doing with the handle of a block when it goes away. */
const interactions = {
  "a finger on its handle": (handle: Element) => {
    pointer(handle, "pointerdown");
  },
  "a native drag": (_handle: Element, editor: Editor) => {
    beginNativeBlockDrag(editor, { setData() {} } as unknown as DataTransfer);
  },
  "its menu open": (handle: Element) => {
    pointer(handle, "pointerdown");
    pointer(handle, "pointerup");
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
      extensions: [...testDocumentExtensions(), nativeBlockDragExtension],
    });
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
      await act(async () => interact(handle, editor));
      // The software keyboard, another tab or another person deletes it.
      await act(async () => {
        const size = editor.state.doc.firstChild?.nodeSize ?? 0;
        editor.view.dispatch(editor.state.tr.delete(0, size));
      });
      expect(editor.state.doc.textContent).toBe("BetaGamma");
      expect(document.body.textContent).not.toContain("Block menu contents");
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
