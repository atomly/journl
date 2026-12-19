// @vitest-environment jsdom

import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useBetterEditor } from "@acme/better-editor/ui/use-better-editor";
import { journlDocument } from "@acme/document/definition";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
test("reference views fetch and render embedded content only through consumer composition", async () => {
  const { ReferenceClientContext } = await import("./reference-client");
  const { ReferenceViews, useReferenceViews } = await import(
    "./reference-views"
  );
  const loadEmbedContent = vi.fn(async () => ({
    blocks: [{ content: "Consumer content", id: "child", type: "paragraph" }],
    status: "ready" as const,
  }));
  const client: import("@acme/references").ReferenceClient = {
    loadEmbedContent,
    loadPreview: async () => ({
      href: "https://example.com/source",
      status: "ready",
      title: "Embedded source",
    }),
    openTarget: () => {},
    resolveUrl: async () => ({ items: [] }),
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function View({ render }: { render: boolean }) {
    const views = useReferenceViews();
    const { editor } = useBetterEditor({
      definition: journlDocument,
      extensions: [views.extension],
      initialBlocks: [
        {
          id: "embed",
          props: {
            blockId: "",
            documentId: "source",
            label: "Embedded",
            resolutionToken: "",
            targetKind: "document",
            url: "https://example.com/source",
            version: 1,
          },
          type: "contentEmbed",
        },
      ],
    });
    return (
      <ReferenceClientContext.Provider value={client}>
        <EditorRoot editor={editor}>
          <EditorContent />
          <ReferenceViews
            store={views}
            renderEmbeddedContent={
              render
                ? (blocks) => <p data-consumer-preview="">{blocks[0]?.id}</p>
                : undefined
            }
          />
        </EditorRoot>
      </ReferenceClientContext.Provider>
    );
  }
  try {
    await act(async () => root.render(<View render={false} />));
    expect(
      container.querySelector('[aria-label="Reference actions"]'),
    ).toBeNull();
    const toggle = container.querySelector<HTMLButtonElement>(
      ".content-embed-toggle",
    );
    expect(toggle).not.toBeNull();
    await act(async () => toggle?.click());
    expect(loadEmbedContent).not.toHaveBeenCalled();
    expect(container.querySelectorAll(".better-editor-tiptap")).toHaveLength(1);
    await act(async () => root.render(<View render={true} />));
    expect(loadEmbedContent).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector("[data-consumer-preview]")?.textContent,
    ).toBe("child");
    expect(container.querySelectorAll(".better-editor-tiptap")).toHaveLength(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
