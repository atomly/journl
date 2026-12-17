import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { dbEnv } from "./env.ts";

const remote = "postgres://writer@pool.example.com:6543/journl";

beforeEach(() => {
  vi.stubEnv("CI", "");
  vi.stubEnv("POSTGRES_LISTEN_URL", undefined);
  vi.stubEnv("POSTGRES_SSL_MODE", undefined);
  vi.stubEnv("POSTGRES_URL", remote);
});
afterEach(() => vi.unstubAllEnvs());

test("notifications use the main connection unless a listen URL is set", () => {
  expect(dbEnv().POSTGRES_LISTEN_URL).toBe(remote);
  const listen = "postgres://reader@session.example.com:5432/journl";
  vi.stubEnv("POSTGRES_LISTEN_URL", listen);
  expect(dbEnv()).toMatchObject({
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
])("SSL mode %s for %s resolves to %s", (mode, url, ssl) => {
  vi.stubEnv("POSTGRES_SSL_MODE", mode);
  vi.stubEnv("POSTGRES_URL", url);
  expect(dbEnv()).toMatchObject({
    POSTGRES_LISTEN_SSL: ssl,
    POSTGRES_SSL: ssl,
  });
});

test("derived settings are still available when CI skips validation", () => {
  vi.stubEnv("CI", "1");
  expect(dbEnv()).toMatchObject({
    POSTGRES_LISTEN_URL: remote,
    POSTGRES_SSL: true,
  });
});
