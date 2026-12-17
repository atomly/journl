import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

type PostgresSslMode = "auto" | "require" | "disable";

/** `auto` encrypts every connection except those to this machine. */
function resolveSsl(url: string, mode: PostgresSslMode | undefined) {
  if (mode === "require" || mode === "disable") return mode === "require";
  return !(URL.canParse(url) && LOOPBACK_HOSTS.has(new URL(url).hostname));
}

/**
 * Database settings, with every default and derived value already applied.
 * Connection code uses these as they are and makes no decisions of its own.
 *
 * Defaults are applied outside `createEnv` because validation is skipped in CI,
 * which would otherwise leave them undefined.
 */
export function dbEnv() {
  const env = createEnv({
    experimental__runtimeEnv: {},
    server: {
      /** Direct or session-mode URL. LISTEN does not work through a transaction pooler. */
      POSTGRES_LISTEN_URL: z.url().optional(),
      POSTGRES_SSL_MODE: z.enum(["auto", "require", "disable"]).default("auto"),
      POSTGRES_URL: z.url(),
    },
    skipValidation:
      !!process.env.CI || process.env.npm_lifecycle_event === "lint",
  });
  const listenUrl = env.POSTGRES_LISTEN_URL || env.POSTGRES_URL;
  return {
    ...env,
    POSTGRES_LISTEN_SSL: resolveSsl(listenUrl, env.POSTGRES_SSL_MODE),
    POSTGRES_LISTEN_URL: listenUrl,
    POSTGRES_SSL: resolveSsl(env.POSTGRES_URL, env.POSTGRES_SSL_MODE),
  };
}
