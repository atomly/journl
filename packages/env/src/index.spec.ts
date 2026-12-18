import { afterEach, beforeEach, expect, expectTypeOf, test, vi } from "vitest";
import { z } from "zod";
import { createEnv } from "./index.ts";

beforeEach(() => {
  vi.stubEnv("CI", "");
  vi.stubEnv("TEST_SECRET", "private-value");
  vi.stubEnv("TEST_PORT", undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const create = () =>
  createEnv({
    runtimeEnv: { TEST_MODE: "shared-value" },
    server: {
      TEST_PORT: z.string().default("3000").transform(Number),
      TEST_SECRET: z.string().min(5),
    },
    shared: { TEST_MODE: z.string() },
  });

test("reads settings with defaults, transforms and their types", () => {
  const env = create();
  expect(env).toEqual({
    TEST_MODE: "shared-value",
    TEST_PORT: 3000,
    TEST_SECRET: "private-value",
  });
  expectTypeOf(env.TEST_PORT).toEqualTypeOf<number>();
});

test("runtime values replace those in process.env", () => {
  const env = createEnv({
    runtimeEnv: { TEST_SECRET: "worked out" },
    server: { TEST_SECRET: z.string() },
  });
  expect(env.TEST_SECRET).toBe("worked out");
});

test("reports every invalid setting by name, without its value", () => {
  vi.stubEnv("TEST_SECRET", "oops");
  const createInvalid = () =>
    createEnv({
      runtimeEnv: {},
      server: { TEST_MISSING: z.string(), TEST_SECRET: z.string().min(5) },
    });
  expect(createInvalid).toThrow(/TEST_MISSING: .+\nTEST_SECRET: /);
  expect(createInvalid).not.toThrow(/oops/);
});

test("CI accepts missing and invalid settings but still applies defaults", () => {
  vi.stubEnv("CI", "1");
  vi.stubEnv("TEST_SECRET", "oops");
  expect(create()).toMatchObject({ TEST_PORT: 3000, TEST_SECRET: "oops" });
  vi.stubEnv("TEST_SECRET", undefined);
  expect(create().TEST_SECRET).toBeUndefined();
});

test("includes the settings of packages, and its own win", () => {
  const env = createEnv({
    extends: [create()],
    runtimeEnv: { TEST_MODE: "own" },
    server: { TEST_MODE: z.literal("own") },
  });
  expect(env).toMatchObject({ TEST_MODE: "own", TEST_SECRET: "private-value" });
  expectTypeOf(env.TEST_MODE).toEqualTypeOf<"own">();
});

test("the browser reads shared settings only, including through extends", () => {
  vi.stubGlobal("window", {});
  vi.stubEnv("TEST_SECRET", undefined);
  const env = createEnv({
    extends: [create()],
    runtimeEnv: {},
    server: { TEST_OWN: z.string() },
  });
  expect(env.TEST_MODE).toBe("shared-value");
  expect(() => env.TEST_OWN).toThrow("TEST_OWN is a server setting");
  expect(() => env.TEST_SECRET).toThrow("TEST_SECRET is a server setting");
  expect(JSON.stringify(env)).toBe('{"TEST_MODE":"shared-value"}');
});
