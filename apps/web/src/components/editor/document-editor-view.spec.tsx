// @vitest-environment jsdom

import { Extension } from "@tiptap/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { DocumentEditor } from "./document-editor-view";

vi.mock("@acme/ui/use-mobile", () => ({ useIsMobile: () => false }));

test("a changed extension keeps the visible draft and explains how to recover", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const blocks = [{ content: "My draft", id: "p", type: "paragraph" as const }];
  try {
    await act(() => root.render(<DocumentEditor initialBlocks={blocks} />));
    const content = container.querySelector(".ProseMirror");
    expect(content?.textContent).toContain("My draft");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    await act(() =>
      root.render(
        <DocumentEditor
          initialBlocks={blocks}
          extensions={[Extension.create({ name: "extra" })]}
        />,
      ),
    );
    expect(container.querySelector(".ProseMirror")).toBe(content);
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Copy");
    expect(alert?.textContent).not.toContain("resetKey");
  } finally {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
