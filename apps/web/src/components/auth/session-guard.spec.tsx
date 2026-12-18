// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { recheckSession, SessionGuard } from "./session-guard";

const PAGE = "https://journl.test/pages/abc?view=full#line";
const SIGN_IN =
  "/auth/sign-in?reauthenticate=true&redirectTo=%2Fpages%2Fabc%3Fview%3Dfull%23line";

// The auth client keeps the fetch that exists when its module loads.
const getSession = vi.hoisted(() => {
  const fetch = vi.fn<() => Promise<Response>>();
  globalThis.fetch = fetch;
  return fetch;
});
const fixture = vi.hoisted(() => ({
  busy: false,
  draft: "",
  resume: vi.fn(),
  status: "ready",
}));
vi.mock("~/components/editor/editor-writes", () => ({
  useEditorWrites: () => fixture,
  useWriteStatuses: () => [{ busy: fixture.busy, status: fixture.status }],
}));
vi.mock("~/components/chat/chat-presentation", () => ({
  useComposerDraft: () => ({ draft: fixture.draft }),
}));

const location = {
  href: PAGE,
  origin: "https://journl.test",
  reload: vi.fn(),
  replace: vi.fn(),
};
let root: Root;

const signedInAs = (id: string) => async () =>
  Response.json({ session: { id: `session-${id}` }, user: { id } });
const signedOut = async () => Response.json(null);

async function render() {
  await act(async () => {
    root.render(<SessionGuard email="alice@journl.test" owner="alice" />);
  });
}

/** Check the session again and wait until the answer has been handled. */
async function recheck(trigger: () => void = recheckSession) {
  const calls = getSession.mock.calls.length;
  await act(async () => {
    trigger();
    await vi.waitFor(() =>
      expect(getSession.mock.calls.length).toBeGreaterThan(calls),
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("location", location);
  fixture.busy = false;
  fixture.draft = "";
  getSession.mockImplementation(signedInAs("alice"));
  root = createRoot(document.createElement("div"));
  await render();
  await recheck();
  expect(location.replace).not.toHaveBeenCalled();
  expect(location.reload).not.toHaveBeenCalled();
  fixture.resume.mockClear();
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test("an ended session goes to sign-in once and keeps the full address", async () => {
  getSession.mockImplementation(signedOut);
  await recheck(() => window.dispatchEvent(new Event("focus")));
  await recheck();
  expect(location.replace.mock.calls).toEqual([[SIGN_IN]]);
});

test("an answer from before the page opened is ignored", async () => {
  fixture.busy = true;
  await render();
  getSession.mockImplementation(signedOut);
  await recheck();
  await act(() => root.unmount());

  // Signing in again can open the page without reloading the app.
  fixture.busy = false;
  getSession.mockImplementation(signedInAs("alice"));
  root = createRoot(document.createElement("div"));
  await render();
  await recheck();
  expect(location.replace).not.toHaveBeenCalled();
});

test("a page restored from the back/forward cache is checked", async () => {
  getSession.mockImplementation(signedOut);
  await recheck(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  expect(location.replace).toHaveBeenCalledOnce();
});

test.each([
  ["a network error", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["a 500", async () => new Response(null, { status: 500 })],
  ["a 503", async () => Response.json({ message: "Busy" }, { status: 503 })],
  ["a 429", async () => Response.json({ message: "Slow" }, { status: 429 })],
])("%s does not count as signed out", async (_name, response) => {
  getSession.mockImplementation(response);
  await recheck();
  expect(location.replace).not.toHaveBeenCalled();
  expect(location.reload).not.toHaveBeenCalled();
});

test("another user's session reloads the page", async () => {
  getSession.mockImplementation(signedInAs("bob"));
  await recheck();
  expect(location.reload).toHaveBeenCalledOnce();
  expect(location.replace).not.toHaveBeenCalled();
});

const dialog = () => document.querySelector("[role=alertdialog]")?.textContent;

test.each([
  ["edits", { busy: true, draft: "" }, "to save your latest edits"],
  ["a chat message", { busy: false, draft: "Unsent" }, "to send your message"],
])(
  "unsaved %s keep the page and ask the user to sign in",
  async (_name, unsaved, text) => {
    Object.assign(fixture, unsaved);
    await render();
    expect(dialog()).toBeUndefined();
    getSession.mockImplementation(signedOut);
    await recheck();
    expect(dialog()).toContain("You’ve been signed out");
    expect(dialog()).toContain(text);

    // A check that fails says nothing new.
    getSession.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await recheck();
    expect(dialog()).toContain("You’ve been signed out");

    getSession.mockImplementation(signedInAs("bob"));
    await recheck();
    expect(dialog()).toContain("Sign in as alice@journl.test");
    expect(fixture.resume).not.toHaveBeenCalled();

    getSession.mockImplementation(signedInAs("alice"));
    await recheck();
    expect(fixture.resume).toHaveBeenCalledOnce();
    expect(dialog()).toBeUndefined();
    expect(location.replace).not.toHaveBeenCalled();
    expect(location.reload).not.toHaveBeenCalled();
  },
);

test("the page is left once nothing is unsaved anymore", async () => {
  fixture.busy = true;
  await render();
  getSession.mockImplementation(signedOut);
  await recheck();
  expect(location.replace).not.toHaveBeenCalled();
  fixture.busy = false;
  await render();
  expect(location.replace).toHaveBeenCalledOnce();
});
