import { env as authEnv } from "@acme/auth/env";
import { createEnv } from "@acme/env";
import { z } from "zod";

const DEFAULT_WORKFLOW_DATA_DIR = ".workflow-data";

/** A model in AI Gateway, such as `openai/gpt-5-mini`. */
const zGatewayModel = z
  .string()
  .regex(/^[^/\s]+\/[^/\s]+$/, "Expected provider/model");

/** Choose the URLs of this environment. Nobody sets these by hand. */
function resolveUrls() {
  const {
    AUTH_DEV_ORIGINS,
    AUTH_DEV_PROXY_URL,
    NODE_ENV,
    PORT,
    PUBLIC_WEB_URL,
    VERCEL_BRANCH_URL,
    VERCEL_ENV,
    VERCEL_PROJECT_PRODUCTION_URL,
    VERCEL_URL,
  } = process.env;
  const isDevelopment = NODE_ENV === "development";
  const isPreview = VERCEL_ENV === "preview";

  let host: string | undefined;
  if (VERCEL_ENV === "production") host = VERCEL_PROJECT_PRODUCTION_URL;
  if (isPreview) host = VERCEL_URL;
  const baseUrl = host && !isDevelopment ? `https://${host}` : PUBLIC_WEB_URL;

  let productionUrl = PUBLIC_WEB_URL;
  if (VERCEL_PROJECT_PRODUCTION_URL)
    productionUrl = `https://${VERCEL_PROJECT_PRODUCTION_URL}`;
  if (isDevelopment && AUTH_DEV_PROXY_URL)
    productionUrl = new URL(AUTH_DEV_PROXY_URL).origin;

  const trustedOrigins = [baseUrl, PUBLIC_WEB_URL];
  // GitHub's preview links use the branch alias, not the unique VERCEL_URL.
  if (isPreview && VERCEL_BRANCH_URL)
    trustedOrigins.push(`https://${VERCEL_BRANCH_URL}`);
  if (isDevelopment)
    trustedOrigins.push(...parseAuthDevOrigins(AUTH_DEV_ORIGINS));

  return {
    AUTH_BASE_URL: baseUrl,
    AUTH_PRODUCTION_URL: productionUrl,
    AUTH_TRUSTED_ORIGINS: [...new Set(trustedOrigins)].join(","),
    CORS_ORIGIN: isDevelopment ? "http://localhost:3000" : baseUrl,
    SERVER_URL: VERCEL_URL
      ? `https://${VERCEL_URL}`
      : `http://localhost:${PORT ?? 3000}`,
  };
}

/**
 * Passwords are for previews and local development, so you can sign in there
 * without Google or GitHub. Production never offers them.
 */
function allowsPasswords() {
  const { NODE_ENV, VERCEL_ENV } = process.env;
  return VERCEL_ENV === "preview" || NODE_ENV === "development";
}

export const env = createEnv({
  extends: [authEnv],
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    PASSWORDS_ALLOWED: allowsPasswords(),
    ...resolveUrls(),
  },
  server: {
    AI_CHAT_MODEL: zGatewayModel.default("openai/gpt-5-mini"),
    AI_CHECKER_MODEL: zGatewayModel.default("openai/gpt-5-mini"),
    /** Not needed on Vercel, where deployments sign in to the gateway themselves. */
    AI_GATEWAY_API_KEY: z.string().optional(),
    /** Points at another gateway, such as the stand-in for browser tests. */
    AI_GATEWAY_URL: z.url().optional(),
    AI_LOOKUP_MODEL: zGatewayModel.default("openai/gpt-5-nano"),
    /** Research uses OpenAI's own web search, so other providers can't do it. */
    AI_RESEARCH_MODEL: zGatewayModel
      .startsWith("openai/", "Research needs an OpenAI model")
      .default("openai/gpt-5-mini"),
    AI_WRITER_MODEL: zGatewayModel.default("openai/gpt-5-mini"),
    /** Where better-auth runs. Each preview signs in on its own deployment. */
    AUTH_BASE_URL: z.url(),
    /** Where Google and GitHub return after sign-in. They only accept registered URLs. */
    AUTH_PRODUCTION_URL: z.url(),
    /** Origins that may send sign-in requests, separated by commas. */
    AUTH_TRUSTED_ORIGINS: z.string(),
    /** Set by Vercel and GitHub while they build. */
    CI: z.string().optional(),
    /** The one origin that may call the API from another site. */
    CORS_ORIGIN: z.url(),
    CRON_SECRET: z.string().min(16).optional(),
    /** Whether people can set a password and sign in with it. */
    PASSWORDS_ALLOWED: z.boolean(),
    POSTGRES_URL: z.string().url(),
    PUBLIC_WEB_URL: z.string().url(),
    /** Where this server reaches its own API while it renders. */
    SERVER_URL: z.url(),
    VERCEL_DEPLOYMENT_ID: z.string().optional(),
    VERCEL_ENV: z.enum(["development", "preview", "production"]).optional(),
    WORKFLOW_LOCAL_DATA_DIR: z.string().optional(),
    WORKFLOW_TARGET_WORLD: z.string().optional(),
  },
  shared: {
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
  },
});

export function parseAuthDevOrigins(value?: string): Array<string> {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0)
    .map((origin) => {
      try {
        return new URL(origin).origin;
      } catch {
        return null;
      }
    })
    .filter((origin): origin is string => Boolean(origin));
}

export function parseNextDevOrigins(value?: string): Array<string> {
  return [
    ...new Set(
      parseAuthDevOrigins(value).map((origin) => new URL(origin).hostname),
    ),
  ];
}

/**
 * Configure Workflow before initializing the Next.js integration.
 * Keep local state outside .next and preserve history across Worlds.
 *
 * @returns The directory to prepare for local Workflow storage.
 */
export function loadWorkflowEnvironmentVariables(): string {
  const isLocalWorkflow =
    !env.VERCEL_DEPLOYMENT_ID &&
    (!env.WORKFLOW_TARGET_WORLD || env.WORKFLOW_TARGET_WORLD === "local");

  if (isLocalWorkflow) {
    process.env.WORKFLOW_TARGET_WORLD = "local";
    process.env.WORKFLOW_LOCAL_DATA_DIR ??= DEFAULT_WORKFLOW_DATA_DIR;
  }

  return isLocalWorkflow
    ? (env.WORKFLOW_LOCAL_DATA_DIR ?? DEFAULT_WORKFLOW_DATA_DIR)
    : DEFAULT_WORKFLOW_DATA_DIR;
}
