/** @vitest-environment jsdom */
import { AuthProvider } from "@better-auth-ui/react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { authClient } from "~/auth/client";
import { useSignInContinuation } from "./use-sign-in-continuation";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
afterEach(() => window.history.replaceState(null, "", "/"));

test("a password sign-in returns to the address that is current when it finishes", async () => {
  const navigate = vi.fn();
  let finish: ReturnType<typeof useSignInContinuation> | undefined;
  function SignIn() {
    finish = useSignInContinuation();
    return null;
  }
  // Next.js renders the new page before it updates the address.
  window.history.replaceState(null, "", "/account/security");
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <AuthProvider
        authClient={authClient}
        navigate={navigate}
        redirectTo="/journal"
      >
        <SignIn />
      </AuthProvider>,
    ),
  );
  window.history.replaceState(
    null,
    "",
    "/auth/sign-in?redirectTo=%2Faccount%2Fsecurity",
  );
  finish?.({});
  expect(navigate).toHaveBeenCalledWith({ to: "/account/security" });
  await act(async () => root.unmount());
});
