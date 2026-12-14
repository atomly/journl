import { Client } from "pg";
import type { dbEnv } from "./env.ts";
import { supabaseRootCA } from "./supabase-root-ca.ts";

type PostgresSslOption = "require" | false;
type PostgresSslMode = ReturnType<typeof dbEnv>["POSTGRES_SSL_MODE"];

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function resolvePostgresSsl(
  connectionString: string,
  mode: PostgresSslMode,
): PostgresSslOption {
  if (mode === "require") {
    return "require";
  }

  if (mode === "disable") {
    return false;
  }

  try {
    const { hostname } = new URL(connectionString);

    return LOOPBACK_HOSTS.has(hostname) ? false : "require";
  } catch {
    return "require";
  }
}

export function createNotificationClient(env: ReturnType<typeof dbEnv>) {
  const url = new URL(env.POSTGRES_LISTEN_URL ?? env.POSTGRES_URL);
  const sharedPooler = url.hostname.endsWith(".pooler.supabase.com");
  const supabaseDirect = /^db\.[a-z0-9-]+\.supabase\.co$/.test(url.hostname);
  if (sharedPooler && url.port === "6543") url.port = "5432";
  const sessionPort = !url.port || url.port === "5432";
  if (
    !env.POSTGRES_LISTEN_URL &&
    !LOOPBACK_HOSTS.has(url.hostname) &&
    !((sharedPooler || supabaseDirect) && sessionPort)
  )
    return;

  let ssl: boolean | { ca: string; rejectUnauthorized: true } =
    resolvePostgresSsl(url.href, env.POSTGRES_SSL_MODE) === "require";
  if (
    (sharedPooler || supabaseDirect) &&
    !url.searchParams.has("sslrootcert")
  ) {
    // pg gives SSL URL parameters precedence over its TLS options.
    url.searchParams.delete("sslmode");
    url.searchParams.delete("ssl");
    ssl = { ca: supabaseRootCA, rejectUnauthorized: true };
  }
  return new Client({
    application_name: "journl_collaboration_listener",
    connectionString: url.href,
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    query_timeout: 5_000,
    ssl,
  });
}
