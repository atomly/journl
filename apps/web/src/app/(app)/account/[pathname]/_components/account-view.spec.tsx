import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { AuthView } from "./account-view";

const fixture = vi.hoisted(() => ({
  env: { PASSWORDS_ALLOWED: false },
}));
vi.mock("~/env", () => ({ env: fixture.env }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("~/auth/server", () => ({
  auth: {
    api: { listUserAccounts: async () => [{ providerId: "credential" }] },
  },
}));
vi.mock("~/components/auth/settings/settings", () => ({
  Settings: () => null,
}));
vi.mock("~/components/auth/password-card", () => ({
  PasswordCard: ({ hasPassword }: { hasPassword: boolean }) => (
    <div>{hasPassword ? "Change password" : "Set password"}</div>
  ),
}));

test.each([true, false])(
  "shows password management only where passwords are allowed (%s)",
  async (allowed) => {
    fixture.env.PASSWORDS_ALLOWED = allowed;
    const html = renderToStaticMarkup(await AuthView({ pathname: "security" }));
    expect(html.includes("Change password")).toBe(allowed);
  },
);
