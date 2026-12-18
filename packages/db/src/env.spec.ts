import { afterEach, beforeEach, expect, test, vi } from "vitest";

const remote = "postgres://writer@pool.example.com:6543/journl";

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("CI", "");
  vi.stubEnv("POSTGRES_LISTEN_URL", undefined);
  vi.stubEnv("POSTGRES_SSL_MODE", undefined);
  vi.stubEnv("POSTGRES_URL", remote);
});
afterEach(() => vi.unstubAllEnvs());

const readEnv = async () => (await import("./env.ts")).env;

test("notifications use the main connection unless a listen URL is set", async () => {
  expect((await readEnv()).POSTGRES_LISTEN_URL).toBe(remote);
  const listen = "postgres://reader@session.example.com:5432/journl";
  vi.resetModules();
  vi.stubEnv("POSTGRES_LISTEN_URL", listen);
  expect(await readEnv()).toMatchObject({
    POSTGRES_LISTEN_URL: listen,
    POSTGRES_URL: remote,
  });
});

test.each([
  [undefined, remote, true],
  ["auto", "postgres://writer@localhost:5432/journl", false],
  ["auto", "postgres://writer@[::1]:5432/journl", false],
  ["disable", remote, false],
  ["require", "postgres://writer@localhost:5432/journl", true],
])("SSL mode %s for %s resolves to %s", async (mode, url, ssl) => {
  vi.stubEnv("POSTGRES_SSL_MODE", mode);
  vi.stubEnv("POSTGRES_URL", url);
  expect(await readEnv()).toMatchObject({
    POSTGRES_LISTEN_SSL: ssl,
    POSTGRES_SSL: ssl,
  });
});

test("derived settings are still available when CI skips validation", async () => {
  vi.stubEnv("CI", "1");
  expect(await readEnv()).toMatchObject({
    POSTGRES_LISTEN_URL: remote,
    POSTGRES_SSL: true,
  });
});
