// @vitest-environment jsdom

import { createEditor } from "@acme/better-editor/engine/editor";
import { journlDocument } from "@acme/document/definition";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { ReferenceActions } from "./reference-actions";
import { ReferenceSurface } from "./reference-surface";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
test("the button of a reference stays but is disabled, and its surface follows when the note locks or closes", async () => {
  const editor = createEditor({
    definition: journlDocument,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [
      {
        id: "ref",
        props: {
          blockId: "",
          documentId: "source",
          label: "Source",
          resolutionToken: "",
          targetKind: "document",
          url: "https://example.com",
          version: 1,
        },
        type: "referenceCard",
      },
    ],
  });
  const node = editor.state.doc.firstChild?.firstChild;
  if (!node) throw new Error("Missing reference");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const isDisabled = () =>
    host.querySelector<HTMLButtonElement>(
      "button[aria-label='Reference actions']",
    )?.disabled;
  try {
    await act(async () =>
      root.render(
        <ReferenceSurface
          view={{
            dom: document.createElement("div"),
            editor,
            getPos: () => 1,
            key: 0,
            node,
          }}
          renderActions={(target) => <ReferenceActions {...target} />}
        />,
      ),
    );
    expect(isDisabled()).toBe(false);
    await act(async () => editor.setEditable(false));
    expect(isDisabled()).toBe(true);
    expect(host.querySelector('[data-block-surface="true"]')).toBeNull();
    await act(async () => editor.setEditable(true));
    expect(isDisabled()).toBe(false);
    await act(async () => editor.destroy());
    expect(isDisabled()).toBe(true);
  } finally {
    await act(async () => root.unmount());
    editor.destroy();
    host.remove();
  }
});
