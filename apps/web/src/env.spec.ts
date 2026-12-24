import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

function stubRequiredSettings() {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("CI", "");
  vi.stubEnv("AUTH_GITHUB_ID", "test-github-id");
  vi.stubEnv("AUTH_GITHUB_SECRET", "test-github-secret");
  vi.stubEnv("AUTH_GOOGLE_ID", "test-google-id");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "test-google-secret");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_123");
  vi.stubEnv("POSTGRES_URL", "https://example.com/postgres");
  vi.stubEnv("PUBLIC_WEB_URL", "https://example.com");
  vi.stubEnv("SUPABASE_SECRET", "test-supabase-secret");
}

test("validates app env schema with mocked variables", async () => {
  stubRequiredSettings();
  await expect(import("./env")).resolves.toMatchObject({
    env: { PUBLIC_WEB_URL: "https://example.com" },
  });
});

test("research refuses a model that cannot use OpenAI's web search", async () => {
  stubRequiredSettings();
  vi.stubEnv("AI_RESEARCH_MODEL", "anthropic/claude-haiku-4.5");
  await expect(import("./env")).rejects.toThrow(
    "AI_RESEARCH_MODEL: Research needs an OpenAI model",
  );
});

test("CI remains available to Next configuration", async () => {
  vi.stubEnv("CI", "1");
  const { env } = await import("./env");
  expect(env.CI).toBe("1");
});

test.each([
  {
    data: undefined,
    deployment: undefined,
    expected: ".workflow-data",
    local: true,
    world: undefined,
  },
  {
    data: "/tmp/custom-workflows",
    deployment: undefined,
    expected: "/tmp/custom-workflows",
    local: true,
    world: "local",
  },
  {
    data: "/tmp/custom-workflows",
    deployment: undefined,
    expected: ".workflow-data",
    local: false,
    world: "custom-world",
  },
  {
    data: undefined,
    deployment: "deployment-id",
    expected: ".workflow-data",
    local: false,
    world: undefined,
  },
])(
  "Workflow configuration preserves the selected World: $world, deployment: $deployment",
  async ({ world, deployment, data, expected, local }) => {
    vi.stubEnv("CI", "1");
    vi.stubEnv("WORKFLOW_TARGET_WORLD", world);
    vi.stubEnv("WORKFLOW_LOCAL_DATA_DIR", data);
    vi.stubEnv("VERCEL_DEPLOYMENT_ID", deployment);
    const { loadWorkflowEnvironmentVariables } = await import("./env");
    expect(loadWorkflowEnvironmentVariables()).toBe(expected);
    // biome-ignore lint/style/noProcessEnv: Assert the environment read directly by the Workflow SDK.
    expect(process.env.WORKFLOW_TARGET_WORLD).toBe(local ? "local" : world);
    // biome-ignore lint/style/noProcessEnv: Assert the environment read directly by the Workflow SDK.
    expect(process.env.WORKFLOW_LOCAL_DATA_DIR).toBe(local ? expected : data);
  },
);

test("Next development origins contain unique hostnames without ports", async () => {
  vi.stubEnv("CI", "1");
  const { parseNextDevOrigins } = await import("./env");
  expect(
    parseNextDevOrigins(
      "http://localhost:50000, https://localhost:50001, https://example.com/path, invalid",
    ),
  ).toEqual(["localhost", "example.com"]);
});

describe("URLs", () => {
  const site = "https://journl.example";
  const production = "https://journl-production.vercel.app";
  const deployment = "https://journl-deployment123.vercel.app";
  const branch = "https://journl-git-feature.vercel.app";

  // Validation is skipped here, so these also prove that the values exist in CI.
  beforeEach(() => {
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

  function stubVercel(environment: "preview" | "production") {
    vi.stubEnv("VERCEL_ENV", environment);
    vi.stubEnv("VERCEL_URL", new URL(deployment).host);
    vi.stubEnv("VERCEL_BRANCH_URL", new URL(branch).host);
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", new URL(production).host);
  }

  const readEnv = async () => (await import("./env")).env;

  test.each([
    ["production", "preview", true],
    ["production", "production", false],
    ["production", undefined, false],
    ["test", undefined, false],
    ["development", undefined, true],
    ["development", "development", true],
  ])(
    "NODE_ENV=%s and VERCEL_ENV=%s decide whether passwords are allowed",
    async (nodeEnv, vercelEnv, allowed) => {
      vi.stubEnv("NODE_ENV", nodeEnv);
      vi.stubEnv("VERCEL_ENV", vercelEnv);
      expect((await readEnv()).PASSWORDS_ALLOWED).toBe(allowed);
    },
  );

  test("development uses the public URL and trusts the listed origins", async () => {
    const local = "http://localhost:50000";
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PORT", "50000");
    vi.stubEnv("PUBLIC_WEB_URL", local);
    vi.stubEnv("AUTH_DEV_ORIGINS", "http://192.168.4.101:50000, invalid");
    expect(await readEnv()).toMatchObject({
      AUTH_BASE_URL: local,
      AUTH_PRODUCTION_URL: local,
      AUTH_TRUSTED_ORIGINS: `${local},http://192.168.4.101:50000`,
      CORS_ORIGIN: "http://localhost:3000",
      SERVER_URL: local,
    });
  });

  test("the development proxy only changes where OAuth returns", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("AUTH_DEV_PROXY_URL", `${production}/path`);
    expect(await readEnv()).toMatchObject({
      AUTH_BASE_URL: site,
      AUTH_PRODUCTION_URL: production,
      AUTH_TRUSTED_ORIGINS: site,
    });
  });

  test("a preview signs in on its own URLs and returns through production", async () => {
    stubVercel("preview");
    expect(await readEnv()).toMatchObject({
      AUTH_BASE_URL: deployment,
      AUTH_PRODUCTION_URL: production,
      AUTH_TRUSTED_ORIGINS: `${deployment},${site},${branch}`,
      CORS_ORIGIN: deployment,
      SERVER_URL: deployment,
    });
  });

  test("production ignores branch and development URLs", async () => {
    stubVercel("production");
    vi.stubEnv("AUTH_DEV_ORIGINS", "http://localhost:50000");
    vi.stubEnv("AUTH_DEV_PROXY_URL", "https://proxy.example");
    expect(await readEnv()).toMatchObject({
      AUTH_BASE_URL: production,
      AUTH_PRODUCTION_URL: production,
      AUTH_TRUSTED_ORIGINS: `${production},${site}`,
      CORS_ORIGIN: production,
      SERVER_URL: deployment,
    });
  });

  test("a server outside Vercel uses the public URL", async () => {
    expect(await readEnv()).toMatchObject({
      AUTH_BASE_URL: site,
      AUTH_PRODUCTION_URL: site,
      AUTH_TRUSTED_ORIGINS: site,
      CORS_ORIGIN: site,
      SERVER_URL: "http://localhost:3000",
    });
  });

  test("the browser can import env but not read server URLs", async () => {
    vi.stubEnv("CI", "");
    vi.stubGlobal("window", {});
    const { env } = await import("./env");
    expect(env.NODE_ENV).toBe("production");
    expect(() => env.SERVER_URL).toThrow("SERVER_URL is a server setting");
  });
});
