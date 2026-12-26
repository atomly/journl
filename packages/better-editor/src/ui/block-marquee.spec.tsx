// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { type DocumentBlock, testDocument } from "../testing/contract";
import { BlockMarquee } from "./block-marquee";
import { EditorContent } from "./editor-content";
import { EditorRoot } from "./editor-root";
import { useEditor } from "./use-editor";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => vi.unstubAllGlobals());

function Day({ editable, name }: { editable: boolean; name: string }) {
  const [initialBlocks] = useState((): DocumentBlock[] => [
    { content: name, id: name, type: "paragraph" },
  ]);
  const { editor } = useEditor({
    definition: testDocument,
    editable,
    initialBlocks,
  });
  return (
    <EditorRoot editor={editor} aria-label={name}>
      <EditorContent />
    </EditorRoot>
  );
}

test("a press in a read-only editor selects nothing in the editor beside it", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    addEventListener() {},
    matches: query.includes("pointer: fine"),
    removeEventListener() {},
  }));
  // jsdom has no layout. ProseMirror asks what is under every press.
  const layout = document.elementFromPoint;
  document.elementFromPoint = () => null;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <BlockMarquee>
        <Day editable name="Mine" />
        <Day editable={false} name="Shared" />
      </BlockMarquee>,
    ),
  );
  /** Whether the marquee takes a press in the blank space of an editor. */
  const takes = (name: string) => {
    const blank = host.querySelector(
      `[aria-label="${name}"] .better-editor-tiptap`,
    );
    if (!blank) throw new Error(`Missing editor: ${name}`);
    const press = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    act(() => void blank.dispatchEvent(press));
    return press.defaultPrevented;
  };
  try {
    expect(takes("Mine")).toBe(true);
    expect(takes("Shared")).toBe(false);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    document.elementFromPoint = layout;
  }
});
