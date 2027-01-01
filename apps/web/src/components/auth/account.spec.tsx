// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BetterAuthProvider } from "./better-auth-provider";
import { ActiveSessions } from "./settings/security/active-sessions";
import { LinkedAccounts } from "./settings/security/linked-accounts";
import { SignIn } from "./sign-in";
import { SignOut } from "./sign-out";

// The screens are copies from Better Auth UI. These tests check them with the
// settings, addresses and answers that Journl gives them.

type Answer = { body: unknown; status?: number };

const fixture = vi.hoisted(() => {
  const answers = new Map<string, Answer>();
  const requests: { body: unknown; path: string }[] = [];
  // The auth client keeps the `fetch` it finds when it is imported.
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const path = String(input).split("/api/auth")[1]?.split("?")[0] ?? "";
    requests.push({
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      path,
    });
    const { body, status } = answers.get(path) ?? { body: null };
    return Response.json(body, { status });
  });
  return {
    answers,
    clearPageCache: vi.fn<() => Promise<void>>(),
    requests,
    router: { push: vi.fn(), replace: vi.fn() },
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => fixture.router,
}));
vi.mock("~/app/_actions/clear-page-cache.action", () => ({
  clearPageCacheAction: fixture.clearPageCache,
}));
vi.mock("~/components/editor/editor-writes", () => ({
  useSignOut:
    () =>
    (_path: string, { open }: { open(): void }) =>
      open(),
}));

const load = { assign: vi.fn(), replace: vi.fn() };
let container: HTMLDivElement;
let root: Root;

/** Show a screen at an address of the app. */
async function open(address: string, screen: ReactNode) {
  vi.stubGlobal(
    "location",
    Object.assign(new URL(address, "https://journl.test"), load),
  );
  await act(async () =>
    root.render(
      <BetterAuthProvider key={address}>{screen}</BetterAuthProvider>,
    ),
  );
}

async function press(name: string) {
  const button = await vi.waitFor(() => {
    const found = [...container.querySelectorAll("button")].find(
      (item) =>
        (item.getAttribute("aria-label") ?? item.textContent) === name &&
        !item.disabled,
    );
    if (!found) throw new Error(`No button "${name}"`);
    return found;
  });
  await act(async () => button.click());
}

const sentTo = (path: string) =>
  fixture.requests.filter((request) => request.path === path);

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.clearPageCache.mockResolvedValue();
  // Google and GitHub are not reachable, so signing in stops at the request.
  for (const path of ["/link-social", "/sign-in/social"])
    fixture.answers.set(path, { body: { message: "Stopped" }, status: 400 });
  fixture.answers.set("/get-session", {
    body: { session: { id: "session" }, user: { id: "ada" } },
  });
  fixture.answers.set("/list-accounts", { body: [] });
  fixture.answers.set("/sign-out", { body: { success: true } });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  // The auth client stops listening a second after its last reader leaves. Skip
  // that second, or it ends after the test, when there is no window anymore.
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  await act(async () => root.unmount());
  vi.runAllTimers();
  vi.useRealTimers();
  container.remove();
  fixture.answers.clear();
  fixture.requests.length = 0;
  vi.clearAllMocks();
});

test("signing out clears the private pages and opens the home page", async () => {
  await open("/auth/sign-out", <SignOut />);
  await vi.waitFor(() =>
    expect(fixture.router.replace).toHaveBeenCalledWith("/"),
  );
  expect(sentTo("/sign-out")).toHaveLength(1);
  expect(fixture.clearPageCache).toHaveBeenCalledOnce();
  expect(load.replace).not.toHaveBeenCalled();
});

test("signing out loads the home page when the private pages can't be cleared", async () => {
  fixture.clearPageCache.mockRejectedValue(new TypeError("Failed to fetch"));
  await open("/auth/sign-out", <SignOut />);
  await vi.waitFor(() => expect(load.replace).toHaveBeenCalledWith("/"));
  expect(fixture.router.replace).not.toHaveBeenCalled();
});

test("linking an account returns to account security", async () => {
  await open("/account/security", <LinkedAccounts />);
  await press("Link your Google account");
  await vi.waitFor(() =>
    expect(sentTo("/link-social")).toEqual([
      {
        body: expect.objectContaining({
          callbackURL: "/account/security",
          provider: "google",
        }),
        path: "/link-social",
      },
    ]),
  );
});

test("a session list that fails to load shows the server's reason", async () => {
  fixture.answers.set("/list-sessions", {
    body: { code: "SESSIONS_UNAVAILABLE", message: "Sessions are offline" },
    status: 400,
  });
  await open("/account/security", <ActiveSessions />);
  await vi.waitFor(() =>
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "Sessions are offline",
    ),
  );
});

test("signing in again from account security returns there", async () => {
  // The server asks for this when someone signed in too long ago.
  fixture.answers.set("/list-sessions", {
    body: { code: "SESSION_NOT_FRESH", message: "Session is not fresh" },
    status: 403,
  });
  await open("/account/security", <ActiveSessions />);
  await press("Sign in again");
  await vi.waitFor(() => expect(load.assign).toHaveBeenCalledOnce());
  expect(sentTo("/sign-out")).toHaveLength(1);

  await open(load.assign.mock.calls[0]?.[0], <SignIn />);
  expect(window.location.pathname).toBe("/auth/sign-in");
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "Sign in again",
  );
  for (const provider of ["Google", "GitHub"])
    await press(`Continue with ${provider}`);
  await vi.waitFor(() =>
    expect(sentTo("/sign-in/social").map(({ body }) => body)).toEqual([
      expect.objectContaining({
        callbackURL: "/account/security",
        provider: "google",
      }),
      expect.objectContaining({
        callbackURL: "/account/security",
        provider: "github",
      }),
    ]),
  );
});
