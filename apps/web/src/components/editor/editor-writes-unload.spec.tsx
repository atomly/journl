// @vitest-environment jsdom

import { act, type ReactNode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { createTestDocumentSync } from "~/testing/document-sync";
import {
  EditorOwnerProvider,
  EditorWritesProvider,
  useEditorWrites,
  useSignOut,
} from "./editor-writes";

const NOTE = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a7f9b3c";
const SIGN_OUT = "/auth/sign-out";
const fixture = vi.hoisted(() => ({
  documents: undefined as unknown,
}));
vi.mock("~/env", () => ({ env: {} }));
vi.mock("~/documents/client", () => ({
  documentSync: () => fixture.documents,
}));

let documents: ReturnType<typeof createTestDocumentSync>;
function useDocuments(options?: Parameters<typeof createTestDocumentSync>[0]) {
  documents = createTestDocumentSync(options);
  fixture.documents = documents.sync;
}
beforeEach(() => {
  useDocuments();
  localStorage.clear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

function render(children: ReactNode) {
  const root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <EditorWritesProvider>
        <EditorOwnerProvider owner="ada">{children}</EditorOwnerProvider>
      </EditorWritesProvider>,
    ),
  );
  onTestFinished(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}

/** Whether the browser asks before it leaves. */
function unload() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

/** Type in the title of a page, and send nothing. */
function typeTitle() {
  function Title() {
    const writes = useEditorWrites();
    useEffect(() => {
      writes?.titles
        .of({
          document_id: NOTE,
          id: "page",
          title: "Before",
          updated_at: "v1",
          workspace_id: "w",
        })
        .update("After", 60_000);
    }, [writes]);
    return null;
  }
  render(<Title />);
}

test("leaving asks about a title only if the device can't keep it", () => {
  typeTitle();
  expect(unload()).toBe(false);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("The quota has been exceeded.");
  });
  typeTitle();
  expect(unload()).toBe(true);
});

test("signing out asks first about a title, and then forgets it", async () => {
  typeTitle();
  const { asked, choose } = await signOut();
  expect(asked).toBe(true);
  await choose("Sign out anyway");
  expect(localStorage).toHaveLength(0);
});

/** Choose to sign out, and report what happens. */
async function signOut() {
  let leave: ReturnType<typeof useSignOut> | undefined;
  function SignOut() {
    leave = useSignOut();
    return null;
  }
  render(<SignOut />);
  const open = vi.fn();
  const assign = vi.fn();
  vi.stubGlobal("location", { assign });
  await act(async () => leave?.(SIGN_OUT, { open }));
  return {
    asked: Boolean(document.querySelector('[role="alertdialog"]')),
    async choose(name: string) {
      const button = [...document.querySelectorAll("button")].find(
        (item) => item.textContent === name,
      );
      if (!button) throw new Error(`There is no button "${name}"`);
      await act(async () => button.click());
      return assign.mock.calls.flat();
    },
    opened: open.mock.calls.length,
  };
}

test("signing out opens at once when everything is saved", async () => {
  expect(await signOut()).toMatchObject({ asked: false, opened: 1 });
});

test("signing out asks first about edits that this tab did not send yet", async () => {
  documents.type(NOTE, "Not sent");
  const { asked, choose, opened } = await signOut();
  expect({ asked, opened }).toEqual({ asked: true, opened: 0 });
  // The user stays. Nothing happens, and a later reload keeps the edits.
  expect(await choose("Stay signed in")).toEqual([]);
  expect(unload()).toBe(false);
});

test("signing out anyway loads the page in full, without asking again", async () => {
  documents.type(NOTE, "Not sent");
  const { choose } = await signOut();
  expect(await choose("Sign out anyway")).toEqual([SIGN_OUT]);
  expect(unload()).toBe(false);
});

test("signing out asks first about edits that another tab kept on the device", async () => {
  useDocuments({ kept: 1 });
  expect(await signOut()).toMatchObject({ asked: true, opened: 0 });
});
