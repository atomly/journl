// @vitest-environment jsdom

import { emptySnapshot } from "@acme/document/empty-snapshot";
import { act, type ReactNode, useEffect, useEffectEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  afterEach,
  beforeEach,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest";
import { documentClient, useDocument } from "~/documents/client";
import { pageTitles } from "./page-titles";
import { SignOutProvider, useSignOut } from "./sign-out";
import { WritingProvider } from "./writing-provider";

const NOTE = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a7f9b3c";
const SIGN_OUT = "/auth/sign-out";
vi.mock("~/env", () => ({ env: {} }));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // Nothing that is written here reaches the server.
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
});
afterEach(async () => {
  // Edits that wait would count in the next test.
  pageTitles("ada").storage.clear();
  await documentClient.for("ada").forget();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function render(children: ReactNode) {
  const root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <WritingProvider account="ada">
        <SignOutProvider>{children}</SignOutProvider>
      </WritingProvider>,
    ),
  );
  onTestFinished(() => act(() => root.unmount()));
}

/** Type in a note. Nothing answers, so the edit stays unsent. */
function typeText() {
  function Note() {
    const { document } = useDocument(emptySnapshot(NOTE));
    const typed = useEffectEvent(() => {
      document.edit([
        {
          afterId: null,
          block: {
            content: "Not sent",
            id: crypto.randomUUID(),
            type: "paragraph",
          },
          parentId: null,
          type: "insert",
        },
      ]);
    });
    useEffect(() => typed(), []);
    return null;
  }
  render(<Note />);
}

/** Whether the browser asks before it leaves. */
function unload() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

/** Type in the title of a page. Nothing answers, so it stays unsent. */
function typeTitle() {
  render(null);
  pageTitles("ada")
    .of({
      document_id: NOTE,
      id: "1",
      title: "Before",
      updated_at: "v1",
      workspace_id: "home",
    })
    .update("After", 1000);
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
  typeText();
  const { asked, choose, opened } = await signOut();
  expect({ asked, opened }).toEqual({ asked: true, opened: 0 });
  // The user stays, and nothing is lost. This environment has no IndexedDB, so
  // the browser still asks before it leaves.
  expect(await choose("Stay signed in")).toEqual([]);
  expect(unload()).toBe(true);
});

test("signing out anyway loads the page in full, without asking again", async () => {
  typeText();
  const { choose } = await signOut();
  expect(await choose("Sign out anyway")).toEqual([SIGN_OUT]);
  expect(unload()).toBe(false);
});

test("signing out asks first about a title that another tab kept on the device", async () => {
  localStorage.setItem(
    "better-editor-title:1",
    JSON.stringify({
      account: "ada",
      address: "/pages/1",
      documentId: NOTE,
      id: "7d0e5a7f-9b3c-4e7f-b2c6-3f2b8c1e9a4d",
      refused: false,
      rename: {
        id: "7d0e5a7f-9b3c-4e7f-b2c6-3f2b8c1e9a4e",
        keepsIds: true,
        replaces: "Before",
        sent: false,
        title: "After",
      },
      tab: "another tab",
      typed: "After",
    }),
  );
  expect(await signOut()).toMatchObject({ asked: true, opened: 0 });
});
