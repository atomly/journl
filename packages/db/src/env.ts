import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** `auto` encrypts every connection except those to this machine. */
function resolveSsl(url = "", mode = "auto") {
  if (mode === "require" || mode === "disable") return mode === "require";
  return !(URL.canParse(url) && LOOPBACK_HOSTS.has(new URL(url).hostname));
}

/**
 * Settings worked out from others. They are passed as runtime values instead of
 * schema defaults because validation, and so every default, is skipped in CI.
 */
function resolveConnections() {
  const { POSTGRES_LISTEN_URL, POSTGRES_SSL_MODE, POSTGRES_URL } = process.env;
  const listenUrl = POSTGRES_LISTEN_URL || POSTGRES_URL;
  return {
    POSTGRES_LISTEN_SSL: resolveSsl(listenUrl, POSTGRES_SSL_MODE),
    POSTGRES_LISTEN_URL: listenUrl,
    POSTGRES_SSL: resolveSsl(POSTGRES_URL, POSTGRES_SSL_MODE),
  };
}

export const env = createEnv({
  experimental__runtimeEnv: resolveConnections(),
  server: {
    POSTGRES_LISTEN_SSL: z.boolean(),
    /**
     * Direct or session-mode URL, or `POSTGRES_URL` if unset. LISTEN does not
     * work through a transaction pooler.
     */
    POSTGRES_LISTEN_URL: z.url(),
    POSTGRES_SSL: z.boolean(),
    POSTGRES_SSL_MODE: z.enum(["auto", "require", "disable"]).default("auto"),
    POSTGRES_URL: z.url(),
  },
  skipValidation:
    !!process.env.CI || process.env.npm_lifecycle_event === "lint",
});
