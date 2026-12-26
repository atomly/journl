import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import { BetterAuthProvider } from "~/components/auth/better-auth-provider";

const fixture = vi.hoisted(() => ({
  navigate: (_options: { replace?: boolean; to: string }) => {},
  pathname: "/auth/sign-in",
  push: vi.fn(),
  signOut: vi.fn((_path: string, { open }: { open(): void }) => open()),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => fixture.pathname,
  useRouter: () => ({ push: fixture.push, refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("~/auth/client", () => ({
  authClient: { signIn: { social: vi.fn() } },
}));
vi.mock("~/components/editor/editor-writes", () => ({
  useSignOut: () => fixture.signOut,
}));
vi.mock("~/components/auth/auth-provider", () => ({
  AuthProvider: ({
    children,
    emailAndPassword,
    navigate,
  }: {
    children: ReactNode;
    emailAndPassword: { enabled: boolean; forgotPassword: boolean };
    navigate: typeof fixture.navigate;
  }) => {
    fixture.navigate = navigate;
    return (
      <div
        data-password={emailAndPassword.enabled}
        data-forgot-password={emailAndPassword.forgotPassword}
      >
        {children}
      </div>
    );
  },
}));

beforeEach(() => {
  fixture.pathname = "/auth/sign-in";
});

test("nested sign-in providers inherit preview password login without a reset-email link", () => {
  const html = renderToStaticMarkup(
    <BetterAuthProvider passwordSignIn>
      <BetterAuthProvider>Sign in</BetterAuthProvider>
    </BetterAuthProvider>,
  );
  expect(html.match(/data-password="true"/g)).toHaveLength(2);
  expect(html.match(/data-forgot-password="false"/g)).toHaveLength(2);
});

test("production sign-in keeps password login hidden", () => {
  const html = renderToStaticMarkup(
    <BetterAuthProvider passwordSignIn={false}>
      <BetterAuthProvider>Sign in</BetterAuthProvider>
    </BetterAuthProvider>,
  );
  expect(html).not.toContain('data-password="true"');
});

test.each(["/auth/sign-up", "/account/security", "/invite"])(
  "does not expose credential signup or the email-based setup flow on %s",
  (pathname) => {
    fixture.pathname = pathname;
    const html = renderToStaticMarkup(
      <BetterAuthProvider passwordSignIn>Account</BetterAuthProvider>,
    );
    expect(html).not.toContain('data-password="true"');
  },
);

test.each([
  ["/pages/abc?view=full#line", "/pages/abc?view=full#line"],
  ["https://journl.test/journal", "/journal"],
  ["https://evil.test/journal", "/"],
  ["/auth/sign-out", "/auth/sign-out"],
  ["//evil.test", "/"],
  ["/\\\\evil.test", "/"],
  ["javascript:alert(1)", "/"],
])("navigating to %s opens %s without a reload", (to, expected) => {
  renderToStaticMarkup(
    <BetterAuthProvider passwordSignIn>Sign in</BetterAuthProvider>,
  );
  vi.stubGlobal("window", { location: { origin: "https://journl.test" } });
  try {
    fixture.navigate({ to });
  } finally {
    vi.unstubAllGlobals();
  }
  expect(fixture.push).toHaveBeenLastCalledWith(expected);
});

test.each([
  ["/auth/sign-in?reauthenticate=true&redirectTo=%2Fjournal", false, "assign"],
  ["/auth/sign-in", true, "replace"],
] as const)("opening %s loads the page in full", (to, replace, method) => {
  renderToStaticMarkup(
    <BetterAuthProvider passwordSignIn>Sign in</BetterAuthProvider>,
  );
  const location = {
    assign: vi.fn(),
    origin: "https://journl.test",
    replace: vi.fn(),
  };
  vi.stubGlobal("window", { location });
  fixture.push.mockClear();
  try {
    fixture.navigate({ replace, to });
  } finally {
    vi.unstubAllGlobals();
  }
  expect(location[method]).toHaveBeenCalledExactlyOnceWith(to);
  expect(fixture.push).not.toHaveBeenCalled();
});

test("signing out can ask about unsaved edits before it opens", () => {
  fixture.signOut.mockImplementationOnce(() => {});
  renderToStaticMarkup(
    <BetterAuthProvider passwordSignIn>Sign in</BetterAuthProvider>,
  );
  vi.stubGlobal("window", { location: { origin: "https://journl.test" } });
  fixture.push.mockClear();
  try {
    fixture.navigate({ to: "/auth/sign-out" });
  } finally {
    vi.unstubAllGlobals();
  }
  expect(fixture.signOut).toHaveBeenLastCalledWith("/auth/sign-out", {
    open: expect.any(Function),
  });
  expect(fixture.push).not.toHaveBeenCalled();
});
