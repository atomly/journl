// @vitest-environment jsdom

import type { ReferenceClient } from "@acme/references";
import { Extension } from "@tiptap/core";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { DocumentPreview } from "./document-editor-view";
import { EditorOwnerProvider } from "./editor-writes";
import { ReferenceClientContext } from "./reference-client";
import { SaveStatus } from "./save-status";

vi.mock("@acme/ui/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("next/navigation", () => ({ usePathname: () => "/pages/1" }));

const blocks = [{ content: "My draft", id: "p", type: "paragraph" as const }];

function workspace() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  return {
    container,
    render: (children: ReactNode) =>
      act(() =>
        root.render(
          <EditorOwnerProvider owner="reader">
            <header>
              <SaveStatus />
            </header>
            <main>{children}</main>
          </EditorOwnerProvider>,
        ),
      ),
  };
}

test("changing a mounted preview extension leaves the content and header alone", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  onTestFinished(() => {
    warn.mockRestore();
  });
  const { container, render } = workspace();
  await render(<DocumentPreview blocks={blocks} />);
  const content = container.querySelector(".ProseMirror");
  expect(content?.textContent).toContain("My draft");
  await render(
    <DocumentPreview
      blocks={blocks}
      extensions={[Extension.create({ name: "extra" })]}
    />,
  );
  expect(container.querySelector(".ProseMirror")).toBe(content);
  expect(container.querySelector("header button")).toBeNull();
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("extensions"));
});

test("a preview shows new blocks, and stays as it is while they are the same", async () => {
  const { container, render } = workspace();
  const preview = (content: string) => (
    <DocumentPreview blocks={[{ content, id: "p", type: "paragraph" }]} />
  );
  await render(preview("Before"));
  const content = container.querySelector(".ProseMirror");
  await render(preview("Before"));
  expect(container.querySelector(".ProseMirror")).toBe(content);
  await render(preview("After"));
  expect(container.querySelector(".ProseMirror")?.textContent).toBe("After");
});

test("a document that cannot open uses the header dialog until the view closes", async () => {
  const { container, render } = workspace();
  await render(<DocumentPreview blocks={[...blocks, ...blocks]} />);
  expect(container.querySelector('main [role="alert"]')).toBeNull();
  expect(container.querySelector("header")?.textContent).toContain(
    "can’t be edited safely",
  );
  const dialog = document.querySelector('[role="alertdialog"]');
  expect(dialog?.textContent).toContain("Try reopening");
  expect(dialog?.textContent).not.toContain("Discard");
  await render(null);
  expect(container.querySelector("header button")).toBeNull();
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
});

test("an embedded note that cannot open says so inline and leaves the host editable", async () => {
  const client: ReferenceClient = {
    // Repeated block IDs cannot be read, like a damaged stored note.
    loadEmbedContent: async () => ({
      blocks: [...blocks, ...blocks],
      status: "ready" as const,
    }),
    loadPreview: async () => ({ status: "ready", title: "Embedded" }),
    openTarget: () => {},
    resolveUrl: async () => ({ items: [] }),
  };
  const { container, render } = workspace();
  await render(
    <ReferenceClientContext.Provider value={client}>
      <DocumentPreview
        blocks={[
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
        ]}
      />
    </ReferenceClientContext.Provider>,
  );
  const toggle = container.querySelector<HTMLButtonElement>(
    ".content-embed-toggle",
  );
  if (!toggle) throw new Error("Missing embed toggle");
  await act(async () => toggle.click());
  await vi.waitFor(() =>
    expect(container.querySelector("main")?.textContent).toContain(
      "Referenced content is unavailable.",
    ),
  );
  expect(container.querySelector("header button")).toBeNull();
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
});
