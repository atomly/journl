// @vitest-environment jsdom
import type { Editor } from "@tiptap/core";
import { act, StrictMode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createCollaborativeDocument,
  type EditsState,
  editsStateOf,
} from "../collaboration/collaborative-document";
import type {
  DocumentSnapshot,
  DocumentTransport,
} from "../collaboration/document-transport";
import type { EditStorage } from "../collaboration/edit-storage";
import { AdapterReadError } from "../serialization/tiptap";
import { connectDocument } from "../testing/connected-documents";
import { testDocument } from "../testing/contract";
import { createDevice } from "../testing/memory-storage";
import { EditorContent } from "./editor-content";
import { useCollaborativeDocument } from "./use-collaborative-document";
import { useCollaborativeEditor } from "./use-collaborative-editor";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type NoteProps = {
  name?: string;
  snapshot: DocumentSnapshot;
  storage: EditStorage;
  transport: DocumentTransport;
};

/** What each view showed last. */
const shown = new Map<
  string,
  { editor?: Editor; error?: unknown; state: EditsState }
>();
beforeEach(() => shown.clear());
const view = (name = "note") => shown.get(name);
const text = (name?: string) => view(name)?.editor?.state.doc.textContent;

function Note({ name = "note", snapshot, storage, transport }: NoteProps) {
  const documents = useMemo(
    () => ({
      open: (snapshot: DocumentSnapshot) =>
        createCollaborativeDocument({
          definition: testDocument,
          snapshot,
          storage,
          transport,
        }),
    }),
    [storage, transport],
  );
  const document = useCollaborativeDocument(documents, snapshot);
  const { editor, error } = useCollaborativeEditor({ document });
  shown.set(name, {
    editor,
    error,
    get state() {
      return editsStateOf(storage);
    },
  });
  return <EditorContent editor={editor} />;
}

const pass = (ms = 1000) =>
  act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const type = (words: string, name?: string) =>
  act(async () => {
    view(name)?.editor?.chain().setTextSelection(2).insertContent(words).run();
  });

function mount() {
  const root = createRoot(document.createElement("div"));
  return {
    show: (...views: NoteProps[]) =>
      act(async () =>
        root.render(
          <StrictMode>
            {views.map((props) => (
              <Note key={props.name} {...props} />
            ))}
          </StrictMode>,
        ),
      ),
    unmount: () => act(async () => root.unmount()),
  };
}

test("a note is shown and editable at once, and what is typed is saved once", async () => {
  const { changes, connect, server, snapshot } = connectDocument("a", "b");
  const { transport } = connect();
  const storage = createDevice().openTab();
  const { show, unmount } = mount();
  await show({ snapshot, storage, transport });
  expect(text()).toBe("ab");
  expect(view()?.editor?.isEditable).toBe(true);
  expect(view()?.state).toEqual({ unsaved: false });

  await type("Typed ");
  expect(view()?.state).toEqual({ unsaved: true });
  await pass();
  expect(view()?.state).toEqual({ unsaved: false });
  expect(changes).toHaveLength(1);

  // The last words are sent after the note closes.
  await type("Also ");
  await unmount();
  await pass();
  expect(JSON.stringify((await server.open("note")).blocks)).toContain(
    "Also Typed a",
  );
});

test("a newer snapshot is taken over, and an older one is ignored", async () => {
  const { connect, server, snapshot } = connectDocument("a");
  const transport = { ...connect().transport, subscribe: undefined };
  const storage = createDevice().openTab();
  const { show, unmount } = mount();
  await show({ snapshot, storage, transport });
  const draft = await server.open("note");
  await draft.save(
    [
      {
        data: { content: "Newer", type: "paragraph" },
        id: "a",
        type: "update",
      },
    ],
    { id: "write" },
  );
  const { editor } = view() ?? {};
  await show({ snapshot: await server.load("note"), storage, transport });
  expect(text()).toBe("Newer");
  await show({ snapshot, storage, transport });
  expect(text()).toBe("Newer");
  expect(view()?.editor).toBe(editor);
  await unmount();
});

test("another document replaces the view, and the edits before it are saved", async () => {
  const one = connectDocument("one");
  const two = connectDocument("two");
  const storage = createDevice().openTab();
  const { show, unmount } = mount();
  const [first, second] = [one.connect().transport, two.connect().transport];
  await show({ snapshot: one.snapshot, storage, transport: first });
  await type("My ");
  await show({
    snapshot: { ...two.snapshot, documentId: "other" },
    storage,
    transport: { ...second, subscribe: () => () => {} },
  });
  expect(text()).toBe("two");
  await pass();
  expect(one.changes).toHaveLength(1);
  expect(two.changes).toHaveLength(0);
  await unmount();
});

test("two views of one note show the same text", async () => {
  const { connect, snapshot } = connectDocument("a");
  const { transport } = connect();
  const storage = createDevice().openTab();
  const { show, unmount } = mount();
  await show(
    { name: "left", snapshot, storage, transport },
    { name: "right", snapshot, storage, transport },
  );
  await type("Shared ", "left");
  expect(text("right")).toBe("Shared a");
  await unmount();
});

test("after discarding refused edits, the note opens again as it was saved", async () => {
  const { connect, snapshot } = connectDocument("a");
  const { network, transport } = connect();
  const storage = createDevice().openTab();
  const { show, unmount } = mount();
  await show({ snapshot, storage, transport });
  network.refuse = "refused";
  await type("Bad ");
  await pass();
  const { error } = view()?.state ?? {};
  expect(error?.kind).toBe("refused");

  network.refuse = undefined;
  await act(async () => error?.discard());
  expect(text()).toBe("a");
  expect(view()?.state).toEqual({ unsaved: false });
  await type("Good ");
  await pass();
  expect(view()?.state).toEqual({ unsaved: false });
  expect(text()).toBe("Good a");
  await unmount();
});

test("a damaged snapshot is an error of its view, not of the page", async () => {
  const { connect, snapshot } = connectDocument("a");
  const storage = createDevice().openTab();
  const { show, unmount } = mount();
  for (const state of ["AAECAwQF", "not base64!"])
    await show({
      snapshot: { ...snapshot, state },
      storage,
      transport: connect().transport,
    });
  expect(view()?.error).toBeInstanceOf(AdapterReadError);
  expect(view()?.editor).toBeUndefined();
  await unmount();
});

test("rendering on a server reads and sends nothing", () => {
  const { snapshot } = connectDocument("a");
  const called = vi.fn();
  const storage = { ...createDevice().openTab(), take: called };
  const transport = { commit: called, read: called, subscribe: called };
  const html = renderToString(<Note {...{ snapshot, storage, transport }} />);
  expect(html).toMatch(/^<div[^>]*><\/div>$/);
  expect(called).not.toHaveBeenCalled();
});
