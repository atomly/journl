import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { AuthView } from "./account-view";

const fixture = vi.hoisted(() => ({
  env: { NODE_ENV: "production", VERCEL_ENV: "production" },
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

test.each([
  ["production", "preview", true],
  ["development", "development", true],
  ["production", "production", false],
])(
  "password management with NODE_ENV=%s and VERCEL_ENV=%s",
  async (nodeEnv, vercelEnv, visible) => {
    fixture.env.NODE_ENV = nodeEnv;
    fixture.env.VERCEL_ENV = vercelEnv;
    const html = renderToStaticMarkup(await AuthView({ pathname: "security" }));
    expect(html.includes("Change password")).toBe(visible);
  },
);
