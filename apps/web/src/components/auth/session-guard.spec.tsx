// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { recheckSession } from "~/auth/recheck-session";
import { SessionGuard } from "./session-guard";

const PAGE = "https://journl.test/pages/abc?view=full#line";
const SIGN_IN =
  "/auth/sign-in?reauthenticate=true&redirectTo=%2Fpages%2Fabc%3Fview%3Dfull%23line";

// The auth client keeps the fetch that exists when its module loads.
const getSession = vi.hoisted(() => {
  const fetch = vi.fn<() => Promise<Response>>();
  globalThis.fetch = fetch;
  return fetch;
});
const fixture = vi.hoisted(() => ({ draft: "", unsavedTitle: false }));
vi.mock("~/components/editor/editor-writes", () => ({
  useHasUnsavedTitle: () => fixture.unsavedTitle,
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
    root.render(<SessionGuard owner="alice" />);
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
  fixture.unsavedTitle = false;
  fixture.draft = "";
  getSession.mockImplementation(signedInAs("alice"));
  root = createRoot(document.createElement("div"));
  await render();
  await recheck();
  expect(location.replace).not.toHaveBeenCalled();
  expect(location.reload).not.toHaveBeenCalled();
});

afterEach(async () => {
  // The auth client stops listening a second after its last reader leaves. Skip
  // that second, or it ends after the test, when there is no window anymore.
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  await act(() => root.unmount());
  vi.runAllTimers();
  vi.useRealTimers();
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
  fixture.unsavedTitle = true;
  await render();
  getSession.mockImplementation(signedOut);
  await recheck();
  await act(() => root.unmount());

  // Signing in again can open the page without reloading the app.
  fixture.unsavedTitle = false;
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

test("an offline tab stays, and checks again once it is online", async () => {
  getSession.mockRejectedValue(new TypeError("Failed to fetch"));
  await recheck(() => window.dispatchEvent(new Event("focus")));
  expect(location.replace).not.toHaveBeenCalled();

  getSession.mockImplementation(signedOut);
  await recheck(() => window.dispatchEvent(new Event("online")));
  expect(location.replace.mock.calls).toEqual([[SIGN_IN]]);
});

test("another user's session reloads the page", async () => {
  getSession.mockImplementation(signedInAs("bob"));
  await recheck();
  expect(location.reload).toHaveBeenCalledOnce();
  expect(location.replace).not.toHaveBeenCalled();
});

test.each([
  ["page title", { draft: "", unsavedTitle: true }],
  ["chat message", { draft: "Unsent question", unsavedTitle: false }],
])(
  "an unsaved %s keeps the page open until nothing is unsaved",
  async (_name, unsaved) => {
    Object.assign(fixture, unsaved);
    await render();
    getSession.mockImplementation(signedOut);
    await recheck();
    expect(location.replace).not.toHaveBeenCalled();

    Object.assign(fixture, { draft: "", unsavedTitle: false });
    await render();
    expect(location.replace).toHaveBeenCalledOnce();
  },
);
