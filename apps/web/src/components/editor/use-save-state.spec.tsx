// @vitest-environment jsdom

import { emptySnapshot } from "@acme/document/empty-snapshot";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { documentClient, useDocument } from "~/documents/client";
import { pageTitles } from "./page-titles";
import { useSaveState, useUnreadableEntry } from "./use-save-state";
import { WritingProvider } from "./writing-provider";

const snapshot = emptySnapshot("3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a7f9b3c");
const PAGE = "/w/home/pages/1";
const ENTRY = "/w/home/journal/2026-12-23";
vi.mock("~/env", () => ({ env: {} }));

const server = vi.fn<typeof fetch>();
let root: ReturnType<typeof createRoot>;
let shown: ReturnType<typeof useSaveState>;
let note: ReturnType<typeof useDocument>;

function Header() {
  shown = useSaveState();
  return null;
}
function Note() {
  note = useDocument(snapshot, { href: PAGE });
  return null;
}
function UnreadableEntry() {
  useUnreadableEntry(ENTRY);
  return null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", server);
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(() => root.unmount());
  pageTitles("ada").storage.clear();
  await documentClient.for("ada").forget();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const render = (children?: React.ReactNode) =>
  act(async () =>
    root.render(
      <WritingProvider account="ada">
        <Header />
        {children}
      </WritingProvider>,
    ),
  );
const title = () =>
  pageTitles("ada").of({
    document_id: "7d0e5a7f-9b3c-4e7f-b2c6-3f2b8c1e9a4d",
    id: "2",
    title: "Lisbon",
    updated_at: "v1",
    workspace_id: "home",
  });

test("the header shows the most urgent problem of notes, titles and entries", async () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  await render(
    <>
      <Note />
      <UnreadableEntry />
    </>,
  );
  expect(shown).toMatchObject({
    problem: { href: ENTRY, kind: "unreadable", unsaved: false },
    state: "saved",
  });

  // A lost connection is tried again. The title waits for the person.
  server.mockRejectedValue(new TypeError("Failed to fetch"));
  await act(async () => {
    note.document.edit([
      {
        afterId: null,
        block: { id: crypto.randomUUID(), type: "paragraph" },
        parentId: null,
        type: "insert",
      },
    ]);
    await note.document.saveNow().catch(() => {});
  });
  expect(shown).toMatchObject({
    problem: { href: PAGE, kind: "offline", unsaved: true },
    state: "saving",
  });
  await act(async () => title().change("Lisbon", "Trip to Lisbon"));
  expect(shown.problem).toMatchObject({
    href: "/w/home/pages/2",
    kind: "title not saved",
    unsaved: true,
  });

  // Text that can never be saved comes before the title.
  server.mockResolvedValue(
    Response.json({ error: "missing" }, { status: 404 }),
  );
  await act(async () => note.document.saveNow().catch(() => {}));
  expect(shown.problem).toMatchObject({ href: PAGE, kind: "missing" });

  // Nothing can be solved without a connection.
  online.mockReturnValue(false);
  await act(async () => void window.dispatchEvent(new Event("offline")));
  expect(shown.problem).toMatchObject({ kind: "offline", unsaved: true });
  online.mockReturnValue(true);
  await act(async () => void window.dispatchEvent(new Event("online")));

  await act(async () => shown.problem?.discard?.());
  expect(shown.problem).toMatchObject({ kind: "title not saved" });
  await act(async () => shown.problem?.discard?.());
  expect(title().getSnapshot()).toEqual({ state: "saved", title: "Lisbon" });
  expect(shown.problem).toMatchObject({ kind: "unreadable", unsaved: false });
  await render();
  expect(shown).toMatchObject({ problem: undefined, state: "nothing yet" });
});
