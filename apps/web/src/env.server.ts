import { env, parseAuthDevOrigins } from "~/env";

const isDevelopment = env.NODE_ENV === "development";
const isPreview = env.VERCEL_ENV === "preview";
const isProduction = env.VERCEL_ENV === "production";

/** Vercel provides host names without a scheme. */
function httpsUrl(host: string | undefined) {
  const trimmed = host?.trim();
  return trimmed ? `https://${trimmed}` : undefined;
}

const deploymentUrl = httpsUrl(env.VERCEL_URL);
const branchUrl = httpsUrl(env.VERCEL_BRANCH_URL);
const productionUrl = httpsUrl(env.VERCEL_PROJECT_PRODUCTION_URL);

/** The domain of this Vercel deployment. Undefined outside Vercel. */
const vercelUrl = isProduction
  ? productionUrl
  : isPreview
    ? deploymentUrl
    : undefined;

const authBaseUrl = (!isDevelopment && vercelUrl) || env.PUBLIC_WEB_URL;

/**
 * URLs of this app, with every default and derived value already applied.
 * Other code uses these as they are and does not choose between settings.
 *
 * They are separate from `env` because browser code imports that module. Do not
 * import this one there: reading server settings in the browser throws.
 *
 * Values are derived here instead of in the `env` schema because validation is
 * skipped in CI, which would otherwise leave them undefined.
 */
export const urlEnv = {
  /** Where better-auth runs. Each preview signs in on its own deployment. */
  AUTH_BASE_URL: authBaseUrl,
  /**
   * Where Google and GitHub return after sign-in. They only accept registered
   * URLs, so previews and the development proxy go through production.
   */
  AUTH_PRODUCTION_URL:
    isDevelopment && env.AUTH_DEV_PROXY_URL
      ? new URL(env.AUTH_DEV_PROXY_URL).origin
      : (productionUrl ?? env.PUBLIC_WEB_URL),
  /** Origins that may send sign-in requests. */
  AUTH_TRUSTED_ORIGINS: [
    ...new Set([
      authBaseUrl,
      // GitHub's preview links use the branch alias, not the unique VERCEL_URL.
      ...(isPreview && branchUrl ? [branchUrl] : []),
      ...(isDevelopment ? parseAuthDevOrigins(env.AUTH_DEV_ORIGINS) : []),
      env.PUBLIC_WEB_URL,
    ]),
  ],
  /** The one origin that may call the API from another site. */
  CORS_ORIGIN: isDevelopment
    ? "http://localhost:3000"
    : vercelUrl || env.PUBLIC_WEB_URL,
  /** Origins whose links in a document count as links to this app. */
  REFERENCE_ORIGINS: URL.canParse(env.PUBLIC_WEB_URL)
    ? [new URL(env.PUBLIC_WEB_URL).origin]
    : [],
  /** Address shown to visitors and search engines. */
  SITE_URL:
    env.PUBLIC_WEB_URL?.trim() ||
    (isProduction && productionUrl) ||
    deploymentUrl ||
    "http://localhost:3000",
};
