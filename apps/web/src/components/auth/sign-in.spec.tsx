/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { authClient } from "~/auth/client";
import { AuthProvider } from "./auth-provider";
import { SignIn } from "./sign-in";

// The auth client keeps the `fetch` it finds when it is imported.
const respond = vi.hoisted(() => {
  const respond = vi.fn<() => Response>();
  vi.stubGlobal("fetch", async () => respond());
  return respond;
});
const navigate = vi.fn();
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
let container: HTMLDivElement;
let root: Root;

function input(name: string) {
  const element = container.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement))
    throw new Error(`No ${name} field`);
  return element;
}

async function type(name: string, value: string) {
  const element = input(name);
  await act(async () => {
    // React ignores a value set through its own patched setter.
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submit() {
  await act(async () => {
    container.querySelector("form")?.requestSubmit();
  });
}

beforeEach(async () => {
  window.history.replaceState(null, "", "/auth/sign-in?redirectTo=%2Flibrary");
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () =>
    root.render(
      <AuthProvider
        authClient={authClient}
        emailAndPassword={{ enabled: true }}
        Link={({ children, href }) => <a href={href}>{children}</a>}
        navigate={navigate}
        redirectTo="/journal"
      >
        <SignIn />
      </AuthProvider>,
    ),
  );
  await type("email", "maya@example.invalid");
  await type("password", "wrong-password");
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

test("a failed sign-in explains why in the form and keeps what was typed", async () => {
  respond.mockImplementation(() =>
    Response.json({ code: "INVALID_EMAIL_OR_PASSWORD" }, { status: 401 }),
  );
  await submit();
  await vi.waitFor(() =>
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Check your email and password",
    ),
  );
  expect(input("email").value).toBe("maya@example.invalid");
  expect(input("password").value).toBe("wrong-password");
  expect(navigate).not.toHaveBeenCalled();
});

test("an unverified email goes to verification and keeps the return address", async () => {
  respond.mockImplementation(() =>
    Response.json({ code: "EMAIL_NOT_VERIFIED" }, { status: 403 }),
  );
  await submit();
  await vi.waitFor(() =>
    expect(navigate).toHaveBeenCalledWith({
      to: "/auth/verify-email?redirectTo=%2Flibrary",
    }),
  );
});
