import { afterEach, beforeEach, expect, test, vi } from "vitest";

const site = "https://journl.example";
const production = "https://journl-production.vercel.app";
const deployment = "https://journl-deployment123.vercel.app";
const branch = "https://journl-git-feature.vercel.app";

// Validation is skipped in CI, so these also prove that the values exist there.
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("CI", "1");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("PUBLIC_WEB_URL", site);
  vi.stubEnv("PORT", undefined);
  vi.stubEnv("AUTH_DEV_ORIGINS", undefined);
  vi.stubEnv("AUTH_DEV_PROXY_URL", undefined);
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubEnv("VERCEL_URL", undefined);
  vi.stubEnv("VERCEL_BRANCH_URL", undefined);
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", undefined);
});
afterEach(() => vi.unstubAllEnvs());

function stubVercel(environment: "preview" | "production") {
  vi.stubEnv("VERCEL_ENV", environment);
  vi.stubEnv("VERCEL_URL", new URL(deployment).host);
  vi.stubEnv("VERCEL_BRANCH_URL", new URL(branch).host);
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", new URL(production).host);
}

const readUrls = async () => (await import("./env.server")).urlEnv;
const readApiOrigin = async () => (await import("./env")).getServerApiOrigin();

test("development uses the public URL and trusts the listed origins", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("PUBLIC_WEB_URL", "http://localhost:50000");
  vi.stubEnv("AUTH_DEV_ORIGINS", "http://192.168.4.101:50000, invalid");
  expect(await readUrls()).toEqual({
    AUTH_BASE_URL: "http://localhost:50000",
    AUTH_PRODUCTION_URL: "http://localhost:50000",
    AUTH_TRUSTED_ORIGINS: [
      "http://localhost:50000",
      "http://192.168.4.101:50000",
    ],
    CORS_ORIGIN: "http://localhost:3000",
    REFERENCE_ORIGINS: ["http://localhost:50000"],
    SITE_URL: "http://localhost:50000",
  });
});

test("the development proxy only changes where OAuth returns", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const direct = await readUrls();
  vi.resetModules();
  vi.stubEnv("AUTH_DEV_PROXY_URL", `${production}/path`);
  expect(await readUrls()).toEqual({
    ...direct,
    AUTH_PRODUCTION_URL: production,
  });
});

test("a preview signs in on its own URLs and returns through production", async () => {
  stubVercel("preview");
  expect(await readUrls()).toEqual({
    AUTH_BASE_URL: deployment,
    AUTH_PRODUCTION_URL: production,
    AUTH_TRUSTED_ORIGINS: [deployment, branch, site],
    CORS_ORIGIN: deployment,
    REFERENCE_ORIGINS: [site],
    SITE_URL: site,
  });
});

test("production ignores deployment, branch and development URLs", async () => {
  stubVercel("production");
  vi.stubEnv("AUTH_DEV_ORIGINS", "http://localhost:50000");
  vi.stubEnv("AUTH_DEV_PROXY_URL", "https://proxy.example");
  expect(await readUrls()).toEqual({
    AUTH_BASE_URL: production,
    AUTH_PRODUCTION_URL: production,
    AUTH_TRUSTED_ORIGINS: [production, site],
    CORS_ORIGIN: production,
    REFERENCE_ORIGINS: [site],
    SITE_URL: site,
  });
});

test("a production server outside Vercel uses the public URL", async () => {
  expect(await readUrls()).toEqual({
    AUTH_BASE_URL: site,
    AUTH_PRODUCTION_URL: site,
    AUTH_TRUSTED_ORIGINS: [site],
    CORS_ORIGIN: site,
    REFERENCE_ORIGINS: [site],
    SITE_URL: site,
  });
});

test.each([
  ["production", production],
  ["preview", deployment],
] as const)(
  "without a public URL, the %s site uses its Vercel URL",
  async (environment, expected) => {
    stubVercel(environment);
    vi.stubEnv("PUBLIC_WEB_URL", undefined);
    expect(await readUrls()).toMatchObject({
      REFERENCE_ORIGINS: [],
      SITE_URL: expected,
    });
  },
);

test("the server reaches its own API on this deployment or local port", async () => {
  expect(await readApiOrigin()).toBe("http://localhost:3000");
  vi.resetModules();
  vi.stubEnv("PORT", "50000");
  expect(await readApiOrigin()).toBe("http://localhost:50000");
  vi.resetModules();
  stubVercel("production");
  expect(await readApiOrigin()).toBe(deployment);
});
