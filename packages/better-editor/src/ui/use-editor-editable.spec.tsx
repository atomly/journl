// @vitest-environment jsdom

import { Toolbar } from "@base-ui/react/toolbar";
import { Editor } from "@tiptap/core";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import {
  testDocumentExtensions,
  testDocumentNode as toTiptapDocument,
} from "../testing/extensions";
import { CommandButton } from "./command-button";
import { LinkMenu } from "./link-menu";
import { BoldButton } from "./mark-button";
import { useEditorEditable } from "./use-editor-editable";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
// jsdom has no layout to observe.
vi.stubGlobal(
  "ResizeObserver",
  class {
    disconnect() {}
    observe() {}
    unobserve() {}
  },
);

test("independent command controls disable on destruction and recover with a replacement editor", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const create = () =>
    new Editor({
      content: toTiptapDocument([{ id: "p", type: "paragraph" }]).toJSON(),
      element: document.createElement("div"),
      extensions: testDocumentExtensions(),
    });
  const first = create();
  const replacement = create();
  const run = vi.fn();
  const command = { run };
  function Controls({ editor }: { editor: Editor }) {
    return (
      <Toolbar.Root>
        <CommandButton editor={editor} command={command}>
          Run
        </CommandButton>
        <BoldButton editor={editor} />
      </Toolbar.Root>
    );
  }
  const disabled = () =>
    [...host.querySelectorAll("button")].map(
      (button) =>
        button.disabled || button.getAttribute("aria-disabled") === "true",
    );
  try {
    await act(async () => root.render(<Controls editor={first} />));
    expect(disabled()).toEqual([false, false]);
    await act(async () => first.setEditable(false));
    expect(disabled()).toEqual([true, true]);
    await act(async () => first.setEditable(true));
    expect(disabled()).toEqual([false, false]);
    await act(async () => first.destroy());
    expect(disabled()).toEqual([true, true]);
    await act(async () => host.querySelector("button")?.click());
    expect(run).not.toHaveBeenCalled();
    await act(async () => root.render(<Controls editor={replacement} />));
    expect(disabled()).toEqual([false, false]);
    await act(async () => host.querySelector("button")?.click());
    expect(run).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    first.destroy();
    replacement.destroy();
    host.remove();
  }
});
test("independent editability subscriptions observe destruction and editor replacement", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const create = () =>
    new Editor({
      content: toTiptapDocument([{ id: "p", type: "paragraph" }]).toJSON(),
      element: document.createElement("div"),
      extensions: testDocumentExtensions(),
    });
  const first = create();
  const second = create();
  function Status({ editor }: { editor: Editor }) {
    return (
      <output>{useEditorEditable(editor) ? "editable" : "readonly"}</output>
    );
  }
  try {
    await act(async () => root.render(<Status editor={first} />));
    expect(host.textContent).toBe("editable");
    await act(async () => first.destroy());
    expect(host.textContent).toBe("readonly");
    await act(async () => root.render(<Status editor={second} />));
    expect(host.textContent).toBe("editable");
    await act(async () => second.setEditable(false));
    expect(host.textContent).toBe("readonly");
    await act(async () => second.setEditable(true));
    expect(host.textContent).toBe("editable");
  } finally {
    await act(async () => root.unmount());
    first.destroy();
    second.destroy();
    host.remove();
  }
});

test("the link form closes after destruction and opens again with a new editor", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const create = () =>
    new Editor({
      content: toTiptapDocument([{ id: "p", type: "paragraph" }]).toJSON(),
      element: document.createElement("div"),
      extensions: testDocumentExtensions(),
    });
  const first = create();
  const second = create();
  const render = (editor: Editor) =>
    root.render(<LinkMenu editor={editor} open onOpenChange={() => {}} />);
  const form = () => document.querySelector('[role="dialog"]:not([hidden])');
  try {
    await act(async () => render(first));
    expect(form()).not.toBeNull();
    await act(async () => first.destroy());
    await vi.waitFor(() => expect(form()).toBeNull());
    await act(async () => render(second));
    expect(form()).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    first.destroy();
    second.destroy();
    host.remove();
  }
});

test("the link form doesn't come back by itself once the note can be edited again", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const editor = new Editor({
    content: toTiptapDocument([{ id: "p", type: "paragraph" }]).toJSON(),
    element: document.createElement("div"),
    extensions: testDocumentExtensions(),
  });
  function Links() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Link
        </button>
        <LinkMenu editor={editor} open={open} onOpenChange={setOpen} />
      </>
    );
  }
  const form = () => document.querySelector('[role="dialog"]:not([hidden])');
  const press = () => act(async () => host.querySelector("button")?.click());
  const setEditable = (editable: boolean) =>
    act(async () => editor.setEditable(editable));
  try {
    await act(async () => root.render(<Links />));
    await press();
    expect(form()).not.toBeNull();
    await setEditable(false);
    await vi.waitFor(() => expect(form()).toBeNull());
    await setEditable(true);
    expect(form()).toBeNull();
    // Nor when someone asks for it in the meantime.
    await setEditable(false);
    await press();
    await setEditable(true);
    expect(form()).toBeNull();
    await press();
    expect(form()).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    editor.destroy();
    host.remove();
  }
});
